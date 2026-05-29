import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import {
  isAzureBlobConfigured,
  getDefaultContainerName,
  downloadBlobToBuffer,
  blobExists,
} from './AzureBlobStorageService.js';
import { fieldFixTemplateBlobPath } from './fieldFixBlobPaths.js';

/**
 * Load a field-fix Word/Excel template from Azure Blob (preferred when configured) or local create_ff_documents.
 */
export async function loadFieldFixTemplateBuffer(fileName) {
  if (isAzureBlobConfigured()) {
    const container = getDefaultContainerName();
    const blobPath = fieldFixTemplateBlobPath(fileName);
    if (await blobExists(container, blobPath)) {
      return downloadBlobToBuffer(container, blobPath);
    }
  }
  const candidates = [
    path.join(__dirname, '..', 'create_ff_documents', fileName),
    path.join(process.cwd(), 'backend/create_ff_documents', fileName),
    path.join(process.cwd(), 'create_ff_documents', fileName),
  ];
  for (const localPath of candidates) {
    if (fs.existsSync(localPath)) {
      return fs.readFileSync(localPath);
    }
  }
  const err = new Error(
    `Template "${fileName}" not found. Upload to blob at ${fieldFixTemplateBlobPath(fileName)} or add under backend/create_ff_documents. Run: node backend/scripts/seed-field-fix-templates-to-blob.js`
  );
  err.code = 'TEMPLATE_NOT_FOUND';
  throw err;
}
