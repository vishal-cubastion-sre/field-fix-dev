/**
 * Upload Word/Excel templates from backend/create_ff_documents to Azure Blob
 * under templates/field-fix/{filename}. Requires AZURE_STORAGE_ACCOUNT_NAME +
 * AZURE_NOTIFICATION_BLOB_CONTAINER (managed identity) or connection string for local dev.
 *
 * Usage: node backend/scripts/seed-field-fix-templates-to-blob.js
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const { isAzureBlobConfigured, getDefaultContainerName, uploadBlobBuffer } = await import(
    '../services/AzureBlobStorageService.js'
  );
  const { fieldFixTemplateBlobPath } = await import('../services/fieldFixBlobPaths.js');

  if (!isAzureBlobConfigured()) {
    console.error(
      'Configure AZURE_STORAGE_ACCOUNT_NAME + AZURE_NOTIFICATION_BLOB_CONTAINER (managed identity), or AZURE_NOTIFICATION_BLOB_CONNECTION_STRING for local dev'
    );
    process.exit(1);
  }

  const dir = path.join(__dirname, '..', 'create_ff_documents');
  const names = fs.readdirSync(dir).filter((n) => !n.startsWith('.'));
  const container = getDefaultContainerName();

  for (const name of names) {
    const full = path.join(dir, name);
    if (!fs.statSync(full).isFile()) continue;
    if (!/\.(docx|xlsx|xls)$/i.test(name)) continue;
    const blobPath = fieldFixTemplateBlobPath(name);
    const buf = fs.readFileSync(full);
    const ext = path.extname(name).toLowerCase();
    let contentType = 'application/octet-stream';
    if (ext === '.docx') {
      contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (ext === '.xlsx') {
      contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    } else if (ext === '.xls') {
      contentType = 'application/vnd.ms-excel';
    }
    await uploadBlobBuffer(container, blobPath, buf, contentType);
    console.log(`Uploaded ${blobPath}`);
  }
  console.log('Done.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
