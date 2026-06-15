#!/usr/bin/env node
/**
 * Live smoke test for Falcon UAT JSON APIs (#1 fieldFixSubmission, #2 fieldFixVinAssociation).
 * Loads backend/.env — does not print credentials.
 *
 * Usage: node scripts/smoke_falcon_apis.js
 */
import '../load-env.js';
import { submitFieldFix, associateVins } from '../services/FalconApiService.js';
import { buildVinAssociationRequest } from '../services/falcon/FalconSubmissionMapper.js';

const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
const fieldFixCode = `FFPTEST${stamp}`;

const submissionBody = {
  fieldFixCode,
  fieldFixClass: 'Jisyu-taiou - J',
  startDate: '2026-06-01',
  endDate: '2028-12-31',
  uploadedBy: process.env.FALCON_API_USERNAME || 'FFP',
  fieldFixDescription: 'FFP smoke test field fix',
  status: 'Active',
  accountingOrder: 'TEST123',
  industrialEngineFieldFix: false,
  cftDiscussionNumber: '',
  fotaCampaign: false,
  fotaCampaignId: '',
  comments: 'smoke_falcon_apis.js',
  chassisSelection: {
    selectionMethod: 'UPLOAD_LIST',
    action: 'ADD',
    chassisNumbers: ['FK71R  0700550'],
  },
  oemInstalledParts: [
    {
      partNumber: 'QC000002',
      partDescription: 'DOWEL PIN',
      quantity: 1,
      shippedByOem: false,
      unitPriceLimit: 250.0,
      partType: 'INSTALLED',
    },
  ],
  nonOemParts: [],
  standardLabor: [
    {
      laborCode: '01-001-01-10',
      useLaborStandards: false,
      specifiedLaborHours: 1,
      laborDescription: 'Smoke labor',
    },
  ],
  services: [],
  documents: [],
};

const vinAssociationChassis = ['FK71R  0700550', 'FK71R  0700551', 'FK71R  0702321'];

async function main() {
  if (!process.env.FALCON_API_USERNAME || !process.env.FALCON_API_PASSWORD) {
    console.error('Set FALCON_API_USERNAME and FALCON_API_PASSWORD in backend/.env');
    process.exit(1);
  }
  console.log('Falcon base URL:', process.env.FALCON_API_BASE_URL || '(default UAT2)');
  console.log('API #1 fieldFixSubmission — fieldFixCode:', fieldFixCode);

  const subRes = await submitFieldFix(submissionBody);
  const sub = subRes?.fieldFixResult || {};
  console.log('API #1 OK:', {
    fieldFixCode: sub.fieldFixCode,
    fieldFixId: sub.fieldFixId,
    status: sub.status,
    message: sub.message,
    errors: sub.errors,
  });

  const codeForVin = sub.fieldFixCode || fieldFixCode;
  const vinBody = buildVinAssociationRequest(codeForVin, vinAssociationChassis, 'ADD');
  console.log('API #2 fieldFixVinAssociation — fieldFixCode:', codeForVin);

  const vinRes = await associateVins(vinBody);
  const vin = vinRes?.vinAssociationResult || {};
  console.log('API #2 OK:', {
    fieldFixCode: vin.fieldFixCode,
    totalSubmitted: vin.totalSubmitted,
    totalSuccess: vin.totalSuccess,
    totalFailed: vin.totalFailed,
    successVins: vin.successVins,
    failedVins: vin.failedVins,
  });

  console.log('\nBoth Falcon APIs succeeded.');
}

main().catch((err) => {
  console.error('Falcon smoke test failed:', err.message);
  if (err.falconResponse) {
    console.error('Falcon response:', JSON.stringify(err.falconResponse, null, 2));
  }
  if (err.rawBody) {
    console.error('Raw body:', String(err.rawBody).slice(0, 800));
  }
  process.exit(1);
});
