import { useEffect, useState } from 'react';
import dataManagementService, { type RowsResponse } from '../services/dataManagementService';

export default function LegacyBrowser() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [tables, setTables] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [rows, setRows] = useState<RowsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dataManagementService.legacyStatus().then((s) => {
      setEnabled(s.enabled);
      if (s.enabled) {
        dataManagementService.legacyListTables().then(setTables).catch((e) => setError(e.message));
      }
    });
  }, []);

  useEffect(() => {
    if (!selected) {
      setRows(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const r = await dataManagementService.legacyTableRows(selected, page, 50);
        if (!cancelled) setRows(r);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load legacy rows');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected, page]);

  if (enabled === null) {
    return <div className="px-2 py-6 text-sm text-gray-500">Checking legacy DB status…</div>;
  }

  if (!enabled) {
    return (
      <div className="px-2">
        <div className="rounded border border-dashed border-gray-300 bg-gray-50 px-4 py-8 text-sm text-gray-600">
          Legacy DB is not configured. Set <code>LEGACY_PG_HOST</code>, <code>LEGACY_PG_DATABASE</code>,
          <code>LEGACY_PG_USER</code>, and <code>LEGACY_PG_PASSWORD</code> on the backend to enable read-only
          browsing.
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 px-2 md:flex-row">
      <div className="w-full shrink-0 md:w-64">
        <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500">
          Legacy table
        </label>
        <select
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setPage(1);
          }}
          className="w-full rounded border border-gray-300 bg-white px-2 py-2 text-sm focus:border-[#d80c0c] focus:outline-none"
        >
          <option value="">Select a table…</option>
          {tables.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <div className="min-w-0 flex-1">
        {error && (
          <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        {!selected && (
          <div className="rounded border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500">
            Pick a legacy table to browse rows (read-only).
          </div>
        )}
        {selected && (
          <>
            {loading && <div className="text-sm text-gray-500">Loading…</div>}
            {rows && (
              <>
                <div className="mb-2 text-xs text-gray-500">
                  ~{rows.total.toLocaleString()} rows (estimated)
                </div>
                <div className="overflow-x-auto rounded border border-gray-200 bg-white">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-50 text-gray-500">
                      <tr>
                        {rows.columns.map((c) => (
                          <th key={c.name} className="border-b border-gray-200 px-2 py-1 text-left font-medium">
                            {c.name} <span className="text-gray-400">{c.dataType}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.rows.map((row, i) => (
                        <tr key={i} className="even:bg-gray-50">
                          {rows.columns.map((c) => (
                            <td key={c.name} className="max-w-[260px] truncate border-b border-gray-100 px-2 py-1 font-mono">
                              {row[c.name] === null || row[c.name] === undefined
                                ? '—'
                                : typeof row[c.name] === 'object'
                                  ? JSON.stringify(row[c.name])
                                  : String(row[c.name])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-2 flex items-center justify-end gap-2 text-sm text-gray-600">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40 hover:bg-gray-50"
                  >
                    ← Prev
                  </button>
                  <span>Page {page}</span>
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
                  >
                    Next →
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
