import { useState } from 'react';
import dataManagementService, {
  type DemoValidationResult,
} from '../services/dataManagementService';

type RunSummary = {
  ok: boolean;
  dryRun: boolean;
  zipPath: string;
  startedAt: string;
  finishedAt: string;
};

export default function DemoLoader({ canMutate }: { canMutate: boolean }) {
  const [zipPath, setZipPath] = useState('');
  const [strict, setStrict] = useState(false);
  const [importing, setImporting] = useState(false);
  const [validating, setValidating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [importResult, setImportResult] = useState<RunSummary | null>(null);
  const [validation, setValidation] = useState<DemoValidationResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runImport(dryRun: boolean) {
    setError(null);
    setImporting(true);
    try {
      const r = await dataManagementService.runDemoImport({ zipPath: zipPath || undefined, dryRun });
      setImportResult(r);
    } catch (e: any) {
      setError(e?.message || 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  async function runValidation() {
    setError(null);
    setValidating(true);
    try {
      const r = await dataManagementService.runDemoValidation({
        strict,
        zipPath: zipPath || undefined,
      });
      setValidation(r);
    } catch (e: any) {
      setError(e?.message || 'Validation failed');
    } finally {
      setValidating(false);
    }
  }

  async function runReset() {
    if (!confirm('Delete all rows previously inserted by the demo loader?')) return;
    setError(null);
    setResetting(true);
    try {
      const r = await dataManagementService.resetDemo();
      setImportResult(null);
      alert(`Demo reset complete (${r.deletedRows} ledger entries cleared)`);
    } catch (e: any) {
      setError(e?.message || 'Reset failed');
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="px-2">
      <div className="mb-6 rounded border border-gray-200 bg-white p-4">
        <h2 className="mb-2 text-base font-semibold text-gray-900">Dashboard demo data</h2>
        <p className="text-sm text-gray-600">
          Run the same importer as <code>npm run seed:dashboard-demo</code>, validate the resulting rollups
          against <code>26_expected_dashboard_rollup.csv</code>, or reset the demo batch. All actions are
          audited.
        </p>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-gray-700">ZIP path (optional)</span>
            <input
              type="text"
              value={zipPath}
              onChange={(e) => setZipPath(e.target.value)}
              placeholder="server-side path; leave blank to use the default"
              className="w-96 rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={strict}
              onChange={(e) => setStrict(e.target.checked)}
            />
            <span>Strict (enforce date-relative metrics)</span>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => runImport(true)}
            disabled={importing || !canMutate}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            {importing ? 'Working…' : 'Dry run import'}
          </button>
          <button
            type="button"
            onClick={() => runImport(false)}
            disabled={importing || !canMutate}
            className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
          >
            {importing ? 'Working…' : 'Run import'}
          </button>
          <button
            type="button"
            onClick={runValidation}
            disabled={validating}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            {validating ? 'Validating…' : 'Validate rollups'}
          </button>
          <button
            type="button"
            onClick={runReset}
            disabled={resetting || !canMutate}
            className="ml-auto rounded border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            {resetting ? 'Resetting…' : 'Reset demo'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {importResult && (
        <div className="mb-4 rounded border border-gray-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-semibold text-gray-900">Last import</h3>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
            <Pair label="Status">{importResult.ok ? 'OK' : 'Failed'}</Pair>
            <Pair label="Mode">{importResult.dryRun ? 'Dry run (rolled back)' : 'Committed'}</Pair>
            <Pair label="ZIP">{importResult.zipPath}</Pair>
            <Pair label="Duration">
              {humanDuration(
                new Date(importResult.startedAt).getTime(),
                new Date(importResult.finishedAt).getTime()
              )}
            </Pair>
          </dl>
        </div>
      )}

      {validation && (
        <div className="rounded border border-gray-200 bg-white p-4">
          <h3 className="mb-2 flex items-center gap-3 text-sm font-semibold text-gray-900">
            Rollup validation
            <span
              className={
                'rounded px-2 py-0.5 text-xs ' +
                (validation.pass ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')
              }
            >
              {validation.pass ? 'PASS' : 'FAIL'}
            </span>
            <span className="text-xs font-normal text-gray-500">
              {validation.summary.ok}/{validation.summary.total} OK,&nbsp;
              {validation.summary.mismatch} mismatch,&nbsp;
              {validation.summary.missing} missing
              {validation.summary.extra ? `, ${validation.summary.extra} extra` : ''}
            </span>
          </h3>
          <div className="max-h-[420px] overflow-auto rounded border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="border-b border-gray-200 px-3 py-2 text-left font-medium">CFT</th>
                  <th className="border-b border-gray-200 px-3 py-2 text-left font-medium">Status</th>
                  <th className="border-b border-gray-200 px-3 py-2 text-left font-medium">Diffs</th>
                </tr>
              </thead>
              <tbody>
                {validation.results.map((r) => (
                  <tr key={r.cft} className="even:bg-gray-50">
                    <td className="border-b border-gray-100 px-3 py-1.5 font-mono text-xs">{r.cft}</td>
                    <td className="border-b border-gray-100 px-3 py-1.5">
                      <span
                        className={
                          'rounded px-2 py-0.5 text-xs ' +
                          (r.status === 'ok'
                            ? 'bg-emerald-50 text-emerald-700'
                            : r.status === 'mismatch'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-red-50 text-red-700')
                        }
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="border-b border-gray-100 px-3 py-1.5 text-xs text-gray-700">
                      {r.diffs.length === 0 ? (
                        <span className="text-gray-400">—</span>
                      ) : (
                        <ul className="space-y-0.5">
                          {r.diffs.map((d, i) => (
                            <li key={i} className="font-mono">
                              <span className="font-semibold">{d.key}:</span>{' '}
                              expected <code>{String(d.expected)}</code>{' '}
                              actual <code>{String(d.actual)}</code>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function Pair({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-mono text-gray-900">{children}</dd>
    </div>
  );
}

function humanDuration(startMs: number, endMs: number) {
  const ms = Math.max(0, endMs - startMs);
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}
