import { useCallback, useEffect, useState } from 'react';
import CsvImporter from './CsvImporter';
import dataManagementService from '../services/dataManagementService';

const D2S_COLUMNS = [
  'cl',
  'sold_to_code',
  'customer_name',
  'kit_part_number',
  'possible_order_qty',
  'orders_created_qty',
  'allocated_qty',
  'total_shipment_qty',
  'recall_qty',
  'dealer_stock_qty',
  'changed_on',
  'changed_by',
  'ingested_at',
  'source',
];

export default function D2sCsvLoader({ canMutate }: { canMutate: boolean }) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState<Awaited<
    ReturnType<typeof dataManagementService.getD2sKpiIngestStatus>
  > | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const s = await dataManagementService.getD2sKpiIngestStatus();
      setStatus(s);
    } catch {
      setStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function handleBlobSync(force = false) {
    if (!canMutate) return;
    setSyncing(true);
    setSyncError(null);
    setSyncMessage(null);
    try {
      const result = await dataManagementService.ingestD2sKpiBlob({ force });
      if (result.skipped) {
        setSyncMessage(`No changes — blob already ingested (${result.blobPath}).`);
      } else {
        setSyncMessage(
          `Synced ${result.rowsInserted} rows from ${result.blobPath} (${result.blobLastModified}).`
        );
      }
      await loadStatus();
    } catch (err: unknown) {
      setSyncError(err instanceof Error ? err.message : 'D2S blob sync failed');
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 px-2">
      <div className="rounded border border-gray-200 bg-white p-4">
        <h2 className="mb-1 text-base font-semibold text-gray-900">D2S dashboard data</h2>
        <p className="mb-2 text-sm text-gray-600">
          Weekly KPI file <code className="font-mono text-xs">FFP_KPI_Data_*.xlsx</code> from Azure
          Blob (container <code className="font-mono text-xs">d2s</code>, prefix{' '}
          <code className="font-mono text-xs">d2s/</code>) feeds{' '}
          <code className="font-mono text-xs">d2s_parts_allocations</code> for the Parts dashboard.
          Manual CSV import below remains available for overrides.
        </p>

        <div className="mb-3 rounded border border-slate-100 bg-slate-50 p-3 text-sm text-slate-700">
          {statusLoading ? (
            <p>Loading blob sync status…</p>
          ) : status ? (
            <ul className="list-inside list-disc space-y-1">
              <li>
                Blob ingest:{' '}
                {status.enabled ? (
                  <span className="font-medium text-green-700">enabled</span>
                ) : (
                  <span className="font-medium text-amber-700">disabled</span>
                )}
                {!status.configured && ' (connection string not configured)'}
              </li>
              {status.latestBlob && (
                <li>
                  Latest blob: <code className="font-mono text-xs">{status.latestBlob.path}</code>{' '}
                  ({new Date(status.latestBlob.lastModified).toLocaleString()})
                </li>
              )}
              {status.lastSuccess && (
                <li>
                  Last success: {status.lastSuccess.rows_inserted} rows from{' '}
                  <code className="font-mono text-xs">{status.lastSuccess.blob_path}</code> at{' '}
                  {status.lastSuccess.finished_at
                    ? new Date(status.lastSuccess.finished_at).toLocaleString()
                    : '—'}
                </li>
              )}
            </ul>
          ) : (
            <p>Could not load ingest status.</p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!canMutate || syncing || !status?.enabled}
            onClick={() => handleBlobSync(false)}
            className="rounded bg-[#D80C0C] px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {syncing ? 'Syncing from blob…' : 'Sync from Azure blob'}
          </button>
          <button
            type="button"
            disabled={!canMutate || syncing || !status?.enabled}
            onClick={() => handleBlobSync(true)}
            className="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Force re-sync
          </button>
          <button
            type="button"
            disabled={statusLoading}
            onClick={() => loadStatus()}
            className="rounded border border-gray-300 bg-white px-4 py-2 text-sm text-gray-700"
          >
            Refresh status
          </button>
        </div>
        {syncMessage && <p className="mt-2 text-sm text-green-700">{syncMessage}</p>}
        {syncError && <p className="mt-2 text-sm text-red-600">{syncError}</p>}
      </div>

      <CsvImporter
        canMutate={canMutate}
        lockedTable="d2s_parts_allocations"
        columnTemplate={D2S_COLUMNS}
        heading="D2S · Parts allocations (manual CSV)"
        description={
          'Upload a CSV for d2s_parts_allocations. Rows with source other than d2s_blob are preserved when the weekly blob sync runs.'
        }
      />
    </div>
  );
}
