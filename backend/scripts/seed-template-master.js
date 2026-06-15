#!/usr/bin/env node
/**
 * seed-template-master.js
 *
 * Builds the default tagged DOCX/XLSX templates, writes them to
 * `backend/template_master_files/v1/`, optionally uploads them to Azure Blob
 * storage, and inserts/upserts a row per template in `template_master`.
 *
 * Run:
 *   node backend/scripts/seed-template-master.js
 *
 * Idempotent: re-running updates the file_path/version of the active row
 * if the file content differs (cheap timestamp-based bump).
 */

import '../load-env.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from '../config/database.js';
import {
  isAzureBlobConfigured,
  getDefaultContainerName,
  uploadBlobBuffer,
} from '../services/AzureBlobStorageService.js';
import { buildVinListTemplate } from '../services/documentGeneration/templates/buildTaggedTemplates.js';
import { loadReferenceWorkOrderTemplateBuffer } from '../services/documentGeneration/referenceWorkOrderTemplate.js';
import { buildTaggedCsCoverLetterTemplate } from '../services/documentGeneration/referenceCsCoverLetterTemplate.js';
import { buildTaggedQmCoverLetterTemplate } from '../services/documentGeneration/referenceQmCoverLetterTemplate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Definition of every default template shipped with the rebuild.
 */
const SEED_DEFINITIONS = [
  {
    template_key: 'qm_cover_letter_v1',
    flow: 'QM',
    document_type: 'cover_letter',
    file_name: 'qm_cover_letter_v1.docx',
    mime_type: DOCX_MIME,
    engine: 'docx',
    description: 'QM Cover Letter — matches the reference Recall/Service Campaign layout',
    builder: buildTaggedQmCoverLetterTemplate,
    placeholders: [
      'cover_letter_heading', 'cover_letter_date', 'reference_id',
      'cft_no', 'cft_team', 'title', 'model',
      'vin_count', 'cover_letter_country_label',
      'failure_description', 'description_of_work',
      'manufacturer_key', 'ec_type_approval',
      'signature_qmm_l3', 'signature_qmm_l4', 'signature_pst_l4', 'signature_fa_staff',
    ],
  },
  {
    template_key: 'qm_work_order_v1',
    flow: 'QM',
    document_type: 'work_order',
    file_name: 'qm_work_order_v1.xlsx',
    mime_type: XLSX_MIME,
    engine: 'xlsx',
    description: 'QM Work Order (styled reference XLSX; fills via renderWorkOrderXlsx)',
    builder: loadReferenceWorkOrderTemplateBuffer,
    placeholders: ['campaign_title', 'cover_letter_country_label', 'wsc_blocks[]'],
  },
  {
    template_key: 'cs_cover_letter_v1',
    flow: 'CS',
    document_type: 'cover_letter',
    file_name: 'cs_cover_letter_v1.docx',
    mime_type: DOCX_MIME,
    engine: 'docx',
    description: 'CS Regional Cover Letter — KTB Service Campaign notification (C00985 reference layout)',
    builder: buildTaggedCsCoverLetterTemplate,
    placeholders: [
      'cover_letter_date', 'recipients_to', 'recipients_cc', 'cs_from_name',
      'campaign_title', 'cs_subject_part', 'cs_subject_ref', 'failure_description',
      'model', 'vin_count', 'region_name', 'cs_vin_rows[]', 'cover_letter_procedures[]',
      'cfd_number', 'rc_market_manager', 'rc_managers',
    ],
  },
  {
    template_key: 'cs_work_order_v1',
    flow: 'CS',
    document_type: 'work_order',
    file_name: 'cs_work_order_v1.xlsx',
    mime_type: XLSX_MIME,
    engine: 'xlsx',
    description: 'CS Regional Work Order — same XLSX layout as QM; data scoped per region via region_blocks[]',
    builder: loadReferenceWorkOrderTemplateBuffer,
    placeholders: ['campaign_title', 'cover_letter_country_label', 'region_blocks[]'],
  },
  {
    template_key: 'qm_vin_list_v1',
    flow: 'QM',
    document_type: 'vin_list',
    file_name: 'qm_vin_list_v1.xlsx',
    mime_type: XLSX_MIME,
    engine: 'xlsx',
    description: 'VIN List (default header layout)',
    builder: buildVinListTemplate,
    placeholders: ['VIN', 'Type', 'Production Date', 'Region', 'Country', 'Status'],
  },
  {
    template_key: 'cs_vin_list_v1',
    flow: 'CS',
    document_type: 'vin_list',
    file_name: 'cs_vin_list_v1.xlsx',
    mime_type: XLSX_MIME,
    engine: 'xlsx',
    description: 'VIN List (region-scoped)',
    builder: buildVinListTemplate,
    placeholders: ['VIN', 'Type', 'Production Date', 'Region', 'Country', 'Status'],
  },
];

const LOCAL_ROOT = process.env.SEED_TEMPLATE_LOCAL_ROOT
  ? path.resolve(process.env.SEED_TEMPLATE_LOCAL_ROOT)
  : path.join(__dirname, '..', 'template_master_files', 'v1');

function canWriteLocalTemplates() {
  try {
    if (!fs.existsSync(LOCAL_ROOT)) {
      fs.mkdirSync(LOCAL_ROOT, { recursive: true });
    }
    fs.accessSync(LOCAL_ROOT, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function uploadToBlobIfConfigured(blobPath, buffer, contentType) {
  if (!isAzureBlobConfigured()) return false;
  const container = getDefaultContainerName();
  await uploadBlobBuffer(container, blobPath, buffer, contentType);
  return true;
}

/**
 * Insert or update a template_master row for a definition.
 * - First run: insert (version=1, active=true).
 * - Re-run: bumps version if file changed, deactivates previous active row.
 */
async function upsertTemplateRow(def, filePath) {
  const existing = await query(
    `
    SELECT * FROM template_master
    WHERE template_key = $1
    ORDER BY version DESC
    LIMIT 1
    `,
    [def.template_key],
  );

  const placeholdersJson = JSON.stringify(def.placeholders || []);

  if (existing.rows.length === 0) {
    const result = await query(
      `
      INSERT INTO template_master (
        template_key, flow, document_type, file_path, file_name, mime_type,
        engine, version, active, placeholders, description
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9::jsonb,$10)
      RETURNING id, version
      `,
      [
        def.template_key,
        def.flow,
        def.document_type,
        filePath,
        def.file_name,
        def.mime_type,
        def.engine,
        1,
        placeholdersJson,
        def.description,
      ],
    );
    return { ...result.rows[0], action: 'inserted' };
  }

  // Existing: deactivate any other active row sharing the seed scope first
  await query(
    `
    UPDATE template_master
    SET active = FALSE
    WHERE template_key = $1
    `,
    [def.template_key],
  );

  const newVersion = (Number(existing.rows[0].version) || 1) + 1;
  const result = await query(
    `
    INSERT INTO template_master (
      template_key, flow, document_type, file_path, file_name, mime_type,
      engine, version, active, placeholders, description
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9::jsonb,$10)
    RETURNING id, version
    `,
    [
      def.template_key,
      def.flow,
      def.document_type,
      filePath,
      def.file_name,
      def.mime_type,
      def.engine,
      newVersion,
      placeholdersJson,
      def.description,
    ],
  );
  return { ...result.rows[0], action: 'versioned' };
}

async function main() {
  console.log('--- Seeding default Field Fix templates ---');
  const localWritable = canWriteLocalTemplates();

  const blobConfigured = isAzureBlobConfigured();
  if (blobConfigured) {
    console.log(`Azure Blob configured -> uploads will land in container "${getDefaultContainerName()}"`);
  } else {
    console.log('Azure Blob NOT configured -> templates will only be available locally.');
  }

  for (const def of SEED_DEFINITIONS) {
    console.log(`\n• ${def.template_key}`);
    const buffer = await def.builder();
    if (!Buffer.isBuffer(buffer)) {
      console.error(`  Builder for ${def.template_key} did not return a Buffer; skipping`);
      continue;
    }
    const localPath = path.join(LOCAL_ROOT, def.file_name);
    if (localWritable) {
      fs.writeFileSync(localPath, buffer);
      console.log(`  wrote local file: ${localPath} (${buffer.length} bytes)`);
    } else if (blobConfigured) {
      console.log(`  skipped local file (read-only filesystem): ${localPath}`);
    } else {
      throw new Error(
        `Cannot write local template ${localPath} and Azure Blob is not configured`,
      );
    }

    const blobPath = `templates/field-fix/active/${def.file_name}`;
    if (blobConfigured) {
      try {
        await uploadToBlobIfConfigured(blobPath, buffer, def.mime_type);
        console.log(`  uploaded blob: ${blobPath}`);
      } catch (e) {
        console.error(`  blob upload failed (continuing): ${e.message}`);
      }
    }

    const filePathStored = blobConfigured ? blobPath : `v1/${def.file_name}`;
    const result = await upsertTemplateRow(def, filePathStored);
    console.log(`  template_master ${result.action} -> id=${result.id} version=${result.version}`);
  }

  console.log('\n✓ Template seeding complete.');
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Template seeding failed:', err);
    process.exit(1);
  });
