import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dataManagementService, {
  type LegacyImportRunDetail,
  type LegacyImportRunSummary,
} from '../services/dataManagementService';

type Props = { canMutate: boolean };

const TERMINAL_STATUSES = new Set(['success', 'failed', 'partial_failure', 'cancelled']);

export default function FFP1Importer({ canMutate }: Props) {
  const [ffpDump, setFfpDump] = useState<File | null>(null);
  const [dump12, setDump12] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<number | null>(null);
  const [activeRun, setActiveRun] = useState<LegacyImportRunDetail | null>(null);
  const [runs, setRuns] = useState<LegacyImportRunSummary[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const pollTimer = useRef<number | null>(null);

  const refreshRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const rows = await dataManagementService.legacyImportListRuns(50);
      setRuns(rows);
      if (!activeRunId && rows.length > 0) setActiveRunId(rows[0].id);
    } catch (e: any) {
      setUploadError(e?.message || 'Failed to load runs');
    } finally {
      setLoadingRuns(false);
    }
  }, [activeRunId]);

  useEffect(() => {
    refreshRuns();
  }, [refreshRuns]);

  // Poll the active run while it is in a non-terminal state.
  useEffect(() => {
    if (pollTimer.current) {
      window.clearInterval(pollTimer.current);
      pollTimer.current = null;
    }
    if (activeRunId == null) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const detail = await dataManagementService.legacyImportGetRun(activeRunId);
        if (cancelled) return;
        setActiveRun(detail);
        if (TERMINAL_STATUSES.has(detail.status)) {
          if (pollTimer.current) {
            window.clearInterval(pollTimer.current);
            pollTimer.current = null;
          }
          refreshRuns();
        }
      } catch (e: any) {
        if (cancelled) return;
        setUploadError(e?.message || 'Failed to fetch run');
      }
    };
    tick();
    pollTimer.current = window.setInterval(tick, 2500);
    return () => {
      cancelled = true;
      if (pollTimer.current) {
        window.clearInterval(pollTimer.current);
        pollTimer.current = null;
      }
    };
  }, [activeRunId, refreshRuns]);

  const handleUpload = useCallback(async () => {
    setUploadError(null);
    if (!ffpDump && !dump12) {
      setUploadError('Please choose at least one zip file.');
      return;
    }
    setUploading(true);
    try {
      const res = await dataManagementService.legacyImportUpload({
        ffpDump,
        dump12,
      });
      setActiveRunId(res.runId);
      setFfpDump(null);
      setDump12(null);
      await refreshRuns();
    } catch (e: any) {
      setUploadError(e?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  }, [ffpDump, dump12, refreshRuns]);

  const handleCancel = useCallback(async () => {
    if (activeRunId == null) return;
    if (!confirm(`Request cancellation of run #${activeRunId}?`)) return;
    try {
      await dataManagementService.legacyImportCancel(activeRunId);
    } catch (e: any) {
      setUploadError(e?.message || 'Cancel failed');
    }
  }, [activeRunId]);

  const isRunning = activeRun && !TERMINAL_STATUSES.has(activeRun.status);

  return (
    <div className="px-2">
      <div className="mb-6 rounded border border-gray-200 bg-white p-4">
        <h2 className="mb-2 text-base font-semibold text-gray-900">FFP 1.0 → 2.0 Importer</h2>
        <p className="text-sm text-gray-600">
          Upload <code>FFP_DUMP*.zip</code> (zip of zips with the GD/SM master CSVs) and{' '}
          <code>dump12*.zip</code> (newer SERVICE_MEASURE + SM_FALCON_DATA). The pipeline
          extracts on the server, runs a 15-phase ETL, and migrates everything into the
          FFP 2.0 schema. All historical accountability is attributed to the single{' '}
          <code>demo_admin</code> user — no legacy users are imported.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FilePicker
            label="FFP_DUMP (zip of zips)"
            file={ffpDump}
            onChange={setFfpDump}
            placeholder="Drag in or pick FFP_DUMP*.zip"
          />
          <FilePicker
            label="dump12 (flat zip)"
            file={dump12}
            onChange={setDump12}
            placeholder="Drag in or pick dump12*.zip"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleUpload}
            disabled={uploading || !canMutate || (!ffpDump && !dump12)}
            className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : 'Start migration'}
          </button>
          <button
            type="button"
            onClick={refreshRuns}
            disabled={loadingRuns}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            {loadingRuns ? 'Refreshing…' : 'Refresh runs'}
          </button>
          {isRunning && (
            <button
              type="button"
              onClick={handleCancel}
              className="ml-auto rounded border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-50"
            >
              Request cancel
            </button>
          )}
        </div>

        {uploadError && (
          <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {uploadError}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
        <RunList
          runs={runs}
          activeRunId={activeRunId}
          onSelect={setActiveRunId}
        />
        <RunDetailPanel run={activeRun} />
      </div>
    </div>
  );
}

function FilePicker({
  label,
  file,
  onChange,
  placeholder,
}: {
  label: string;
  file: File | null;
  onChange: (file: File | null) => void;
  placeholder: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="font-medium text-gray-700">{label}</span>
      <div className="flex items-center gap-2 rounded border border-dashed border-gray-300 bg-gray-50 p-3">
        <input
          type="file"
          accept=".zip"
          onChange={(e) => onChange(e.target.files?.[0] || null)}
          className="block w-full text-xs text-gray-600 file:mr-3 file:rounded file:border-0 file:bg-gray-200 file:px-3 file:py-1.5 file:text-xs file:text-gray-800 hover:file:bg-gray-300"
        />
      </div>
      <span className="text-[11px] text-gray-500">
        {file ? `${file.name} (${formatBytes(file.size)})` : placeholder}
      </span>
    </label>
  );
}

function RunList({
  runs,
  activeRunId,
  onSelect,
}: {
  runs: LegacyImportRunSummary[];
  activeRunId: number | null;
  onSelect: (id: number) => void;
}) {
  if (runs.length === 0) {
    return (
      <div className="rounded border border-gray-200 bg-white p-3 text-xs text-gray-500">
        No imports yet.
      </div>
    );
  }
  return (
    <div className="rounded border border-gray-200 bg-white">
      <div className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
        Recent runs
      </div>
      <ul className="max-h-[480px] overflow-auto">
        {runs.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onSelect(r.id)}
              className={
                'flex w-full flex-col gap-0.5 border-b border-gray-100 px-3 py-2 text-left text-xs hover:bg-gray-50 ' +
                (r.id === activeRunId ? 'bg-red-50/40' : '')
              }
            >
              <span className="font-mono text-[11px] text-gray-500">#{r.id}</span>
              <span className="flex items-center gap-2">
                <StatusBadge status={r.status} />
                <span className="font-medium text-gray-800">{r.current_phase || '—'}</span>
              </span>
              <span className="truncate text-[11px] text-gray-500">
                {new Date(r.started_at).toLocaleString()}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RunDetailPanel({ run }: { run: LegacyImportRunDetail | null }) {
  if (!run) {
    return (
      <div className="rounded border border-gray-200 bg-white p-4 text-sm text-gray-500">
        Select a run on the left, or upload a new dump to begin.
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="rounded border border-gray-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold text-gray-900">
            Run #{run.id}
          </h3>
          <StatusBadge status={run.status} />
          {run.cancel_requested && (
            <span className="rounded bg-amber-50 px-2 py-0.5 text-xs text-amber-700">
              cancel requested
            </span>
          )}
          <span className="ml-auto text-[11px] text-gray-500">
            started {new Date(run.started_at).toLocaleString()}
            {run.finished_at ? ` · finished ${new Date(run.finished_at).toLocaleString()}` : ''}
          </span>
        </div>
        <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
          <Pair label="FFP_DUMP">
            {run.ffp_dump_filename
              ? `${run.ffp_dump_filename}${run.ffp_dump_size ? ` (${formatBytes(run.ffp_dump_size)})` : ''}`
              : '—'}
          </Pair>
          <Pair label="dump12">
            {run.dump12_filename
              ? `${run.dump12_filename}${run.dump12_size ? ` (${formatBytes(run.dump12_size)})` : ''}`
              : '—'}
          </Pair>
          <Pair label="Current phase">{run.current_phase || '—'}</Pair>
          <Pair label="Errors">{(run.errors || []).length}</Pair>
        </dl>
        {run.error_message && (
          <div className="mt-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {run.error_message}
          </div>
        )}
      </div>

      <div className="rounded border border-gray-200 bg-white">
        <div className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
          Pipeline phases
        </div>
        <ul className="divide-y divide-gray-100">
          {run.phases.map((phase) => (
            <PhaseRow key={phase.key} phase={phase} />
          ))}
          {run.phases.length === 0 && (
            <li className="px-3 py-2 text-xs text-gray-500">No phases yet.</li>
          )}
        </ul>
      </div>

      {run.validation_report && (
        <ValidationReport report={run.validation_report} />
      )}

      {run.errors && run.errors.length > 0 && (
        <div className="rounded border border-gray-200 bg-white">
          <div className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
            Per-row errors (first 500)
          </div>
          <div className="max-h-[320px] overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-500">
                <tr>
                  <th className="border-b border-gray-200 px-3 py-1.5 text-left">Phase</th>
                  <th className="border-b border-gray-200 px-3 py-1.5 text-left">Table</th>
                  <th className="border-b border-gray-200 px-3 py-1.5 text-left">Source PK</th>
                  <th className="border-b border-gray-200 px-3 py-1.5 text-left">Code</th>
                  <th className="border-b border-gray-200 px-3 py-1.5 text-left">Data</th>
                </tr>
              </thead>
              <tbody>
                {run.errors.map((e) => (
                  <tr key={e.id} className="even:bg-gray-50">
                    <td className="border-b border-gray-100 px-3 py-1 font-mono">{e.phase}</td>
                    <td className="border-b border-gray-100 px-3 py-1 font-mono">{e.source_table}</td>
                    <td className="border-b border-gray-100 px-3 py-1 font-mono">{e.source_pk}</td>
                    <td className="border-b border-gray-100 px-3 py-1 font-mono">{e.error_code}</td>
                    <td className="border-b border-gray-100 px-3 py-1 font-mono text-[11px]">
                      {JSON.stringify(e.error_data)}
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

function PhaseRow({ phase }: { phase: LegacyImportRunDetail['phases'][number] }) {
  const pct =
    phase.total != null && phase.total > 0
      ? Math.min(100, Math.round(((phase.processed ?? 0) / phase.total) * 100))
      : phase.status === 'success'
        ? 100
        : 0;
  const [open, setOpen] = useState(false);
  return (
    <li className="px-3 py-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 text-left text-xs"
      >
        <StatusBadge status={phase.status} />
        <span className="font-medium text-gray-800">{phase.label}</span>
        <span className="ml-auto text-[11px] text-gray-500">
          {phase.processed ?? 0}/{phase.total ?? '?'}
          {phase.errors ? ` · ${phase.errors} err` : ''}
        </span>
      </button>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-gray-100">
        <div
          className={
            'h-full ' +
            (phase.status === 'failed'
              ? 'bg-red-500'
              : phase.status === 'success'
                ? 'bg-emerald-500'
                : 'bg-blue-500')
          }
          style={{ width: `${pct}%`, transition: 'width 250ms ease' }}
        />
      </div>
      {open && phase.summary && (
        <pre className="mt-2 max-h-72 overflow-auto rounded bg-gray-50 p-2 text-[11px] text-gray-700">
          {JSON.stringify(phase.summary, null, 2)}
        </pre>
      )}
    </li>
  );
}

function ValidationReport({ report }: { report: Record<string, unknown> }) {
  const json = useMemo(() => JSON.stringify(report, null, 2), [report]);
  return (
    <div className="rounded border border-gray-200 bg-white">
      <div className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
        Validation report
      </div>
      <pre className="max-h-[420px] overflow-auto p-3 text-[11px] text-gray-700">{json}</pre>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === 'success'
      ? 'bg-emerald-50 text-emerald-700'
      : status === 'failed' || status === 'partial_failure'
        ? 'bg-red-50 text-red-700'
        : status === 'cancelled'
          ? 'bg-gray-100 text-gray-600'
          : status === 'running'
            ? 'bg-blue-50 text-blue-700'
            : 'bg-amber-50 text-amber-700';
  return <span className={`rounded px-2 py-0.5 text-[11px] ${cls}`}>{status}</span>;
}

function Pair({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gray-500">{label}</dt>
      <dd className="font-mono text-gray-900 break-all">{children}</dd>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
