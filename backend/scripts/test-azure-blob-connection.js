/**
 * Connectivity test for Azure Blob Storage.
 *
 * Managed identity (default when AZURE_STORAGE_ACCOUNT_NAME is set):
 *   node backend/scripts/test-azure-blob-connection.js --managed-identity
 *
 * Connection string (local dev fallback):
 *   node backend/scripts/test-azure-blob-connection.js --connection-string
 */
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { BlobServiceClient } from '@azure/storage-blob';
import { DefaultAzureCredential } from '@azure/identity';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const modeArg = process.argv.find((a) => a.startsWith('--'));
const forceManagedIdentity = modeArg === '--managed-identity';
const forceConnectionString = modeArg === '--connection-string';

if (forceManagedIdentity) {
  delete process.env.AZURE_NOTIFICATION_BLOB_CONNECTION_STRING;
}

const container = process.env.AZURE_NOTIFICATION_BLOB_CONTAINER?.trim() || '';
const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME?.trim() || '';
const clientId = process.env.AZURE_CLIENT_ID?.trim() || '';
const rawConn = process.env.AZURE_NOTIFICATION_BLOB_CONNECTION_STRING?.trim() || '';

const useManagedIdentity =
  forceManagedIdentity || (!forceConnectionString && accountName && !rawConn);
const useConnectionString =
  forceConnectionString || (!useManagedIdentity && Boolean(rawConn));

console.log('=== Azure Blob Connectivity Test ===');
console.log('Mode:', useManagedIdentity ? 'managed identity' : useConnectionString ? 'connection string' : '(none)');
console.log('Container:', container || '(missing)');

if (!container) {
  console.error('RESULT: Set AZURE_NOTIFICATION_BLOB_CONTAINER');
  process.exit(1);
}

function buildClient() {
  if (useManagedIdentity) {
    if (!accountName) {
      console.error('RESULT: Set AZURE_STORAGE_ACCOUNT_NAME for managed identity');
      process.exit(1);
    }
    const url = `https://${accountName}.blob.core.windows.net`;
    const options = clientId ? { managedIdentityClientId: clientId } : undefined;
    const credential = new DefaultAzureCredential(options);
    console.log('Account:', accountName);
    if (clientId) console.log('AZURE_CLIENT_ID:', clientId, '(used on Azure for user-assigned MI; locally uses az login / VS Code / etc.)');
    return new BlobServiceClient(url, credential);
  }

  if (!rawConn) {
    console.error('RESULT: Set AZURE_STORAGE_ACCOUNT_NAME (managed identity) or AZURE_NOTIFICATION_BLOB_CONNECTION_STRING');
    process.exit(1);
  }

  const dup = rawConn.includes('DefaultEndpointsProtocol=DefaultEndpointsProtocol');
  if (dup) {
    console.warn('WARNING: Connection string has duplicate DefaultEndpointsProtocol= prefix (auto-fixing)');
  }
  const conn = dup
    ? rawConn.replace('DefaultEndpointsProtocol=DefaultEndpointsProtocol=', 'DefaultEndpointsProtocol=')
    : rawConn;
  const client = BlobServiceClient.fromConnectionString(conn);
  console.log('Account:', client.accountName);
  return client;
}

try {
  const client = buildClient();
  const containerClient = client.getContainerClient(container);

  const exists = await containerClient.exists();
  console.log('Container exists:', exists);
  if (!exists) {
    console.error('RESULT: Container not found (or no read permission)');
    process.exit(1);
  }

  let count = 0;
  for await (const _ of containerClient.listBlobsFlat({ maxPageSize: 5 })) {
    count++;
    if (count >= 5) break;
  }
  console.log('List blobs: OK (sample count:', count, ')');

  const testPath = `_connectivity-test/${Date.now()}.txt`;
  const blob = containerClient.getBlockBlobClient(testPath);
  const payload = `field-fix-portal connectivity test ${new Date().toISOString()}`;
  await blob.upload(payload, Buffer.byteLength(payload), {
    blobHTTPHeaders: { blobContentType: 'text/plain' },
  });
  const downloaded = (await blob.downloadToBuffer()).toString();
  console.log('Upload/download test:', downloaded === payload ? 'PASS' : 'FAIL');
  await blob.deleteIfExists();
  console.log('Cleanup: deleted test blob');
  console.log('');
  console.log('RESULT: Blob storage is WORKING');
} catch (err) {
  console.error('');
  console.error('RESULT: Blob storage FAILED');
  console.error('Error:', err.message);
  if (err.statusCode) console.error('Status:', err.statusCode);
  if (err.code) console.error('Code:', err.code);
  if (useManagedIdentity) {
    console.error('');
    console.error('Managed identity tips:');
    console.error('- Local dev: run `az login` and ensure your user has Storage Blob Data Contributor on the account');
    console.error('- On Azure: assign the app/pod managed identity Storage Blob Data Contributor on the storage account');
    console.error('- Set AZURE_STORAGE_ACCOUNT_NAME and AZURE_NOTIFICATION_BLOB_CONTAINER; remove connection string in prod');
  }
  process.exit(1);
}
