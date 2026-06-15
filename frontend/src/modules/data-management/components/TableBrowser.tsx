import { useEffect, useMemo, useState } from 'react';
import dataManagementService, {
  type RowsResponse,
  type SchemaDomain,
  type TableSummary,
} from '../services/dataManagementService';
import EditRowDialog from './EditRowDialog';

type Props = {
  initialTable?: string | null;
  canEdit?: boolean;
};

export default function TableBrowser({ initialTable = null, canEdit = false }: Props) {
  const [domains, setDomains] = useState<SchemaDomain[]>([]);
  const [selected, setSelected] = useState<string | null>(initialTable);
  const [meta, setMeta] = useState<TableSummary | null>(null);
  const [rows, setRows] = useState<RowsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ mode: 'create' | 'update'; row: Record<string, unknown> | null } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const knownColumnNames = useMemo(
    () => new Set((meta?.columns ?? []).map((c) => c.name)),
    [meta?.columns],
  );

  useEffect(() => {
    dataManagementService.getDomains().then(setDomains).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (initialTable) {
      setSelected(initialTable);
      setPage(1);
    }
  }, [initialTable]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setMeta(null);
    setRows(null);
    setSortColumn(null);
    dataManagementService.getTable(selected).then((m) => {
      if (cancelled) return;
      setMeta(m);
    });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const r = await dataManagementService.listRows(selected, {
          page,
          pageSize,
          sortColumn: sortColumn || undefined,
          sortDir,
          search: search || undefined,
        });
        if (!cancelled) setRows(r);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load rows');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected, page, pageSize, sortColumn, sortDir, search]);

  const totalPages = useMemo(() => {
    if (!rows) return 1;
    return Math.max(1, Math.ceil(rows.total / rows.pageSize));
  }, [rows]);

  function handleSort(col: string) {
    if (sortColumn === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(col);
      setSortDir('asc');
    }
    setPage(1);
  }

  async function handleExportCsv() {
    if (!selected) return;
    const safeSortColumn =
      sortColumn && knownColumnNames.has(sortColumn) ? sortColumn : undefined;
    const safeSortDir: 'asc' | 'desc' = sortDir === 'desc' ? 'desc' : 'asc';
    const safeSearch = search.trim().slice(0, 500) || undefined;
    setExporting(true);
    setError(null);
    try {
      await dataManagementService.exportRowsCsvToFile(selected, {
        sortColumn: safeSortColumn,
        sortDir: safeSortDir,
        search: safeSearch,
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Export failed';
      setError(msg);
    } finally {
      setExporting(false);
    }
  }

  async function handleDelete(row: Record<string, unknown>) {
    if (!selected || !meta) return;
    if (meta.primaryKey.length === 0) {
      setError('Cannot delete: table has no primary key');
      return;
    }
    const pk = meta.primaryKey.length === 1
      ? String(row[meta.primaryKey[0]])
      : meta.primaryKey.map((c) => String(row[c])).join('|');
    if (!confirm(`Delete this row from ${selected}? PK = ${pk}`)) return;
    try {
      setDeleting(true);
      await dataManagementService.deleteRow(selected, pk);
      setRows((r) =>
        r
          ? {
              ...r,
              total: Math.max(0, r.total - 1),
              rows: r.rows.filter((x) => x !== row),
            }
          : r
      );
    } catch (e: any) {
      setError(e?.message || 'Delete failed');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 px-2 md:flex-row">
      {/* Left: table picker */}
      <div className="w-full shrink-0 md:w-64">
        <label className="mb-2 block text-xs font-semibold uppercase tracking-wide text-gray-500">
          Table
        </label>
        <select
          value={selected || ''}
          onChange={(e) => {
            setSelected(e.target.value || null);
            setPage(1);
          }}
          className="mb-3 w-full rounded border border-gray-300 bg-white px-2 py-2 text-sm focus:border-[#d80c0c] focus:outline-none"
        >
          <option value="">Select a table…</option>
          {domains.map((d) => (
            <optgroup key={d.key} label={d.label}>
              {d.tables.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        {meta && (
          <div className="text-xs text-gray-500">
            <div>
              Primary key:{' '}
              <span className="font-mono text-gray-800">
                {meta.primaryKey.length ? meta.primaryKey.join(', ') : '—'}
              </span>
            </div>
            {meta.writable && <div className="mt-1 text-amber-700">Writable</div>}
          </div>
        )}
      </div>

      {/* Right: rows */}
      <div className="min-w-0 flex-1">
        {!selected && (
          <div className="rounded border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500">
            Pick a table to browse rows.
          </div>
        )}
        {selected && (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setSearch(searchInput.trim());
                    setPage(1);
                  }
                }}
                placeholder="Search across text columns… (Enter)"
                className="w-72 rounded border border-gray-300 px-3 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearch(searchInput.trim());
                  setPage(1);
                }}
                className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
              >
                Apply
              </button>
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setSearchInput('');
                    setPage(1);
                  }}
                  className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-50"
                >
                  Clear
                </button>
              )}
              <span className="ml-auto text-xs text-gray-500">
                {rows ? `${rows.total.toLocaleString()} rows` : ''}
              </span>
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleExportCsv()}
                className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-60"
              >
                {exporting ? 'Exporting…' : 'Export CSV'}
              </button>
              {canEdit && meta?.writable && (
                <button
                  type="button"
                  className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000]"
                  onClick={() => setEditing({ mode: 'create', row: null })}
                >
                  + New row
                </button>
              )}
            </div>

            {error && (
              <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="min-w-0 max-w-full overflow-x-auto rounded border border-gray-200 bg-white">
              <table className="w-full min-w-[800px] text-sm">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    {canEdit && meta?.writable && (
                      <th className="w-24 border-b border-gray-200 px-3 py-2 text-left font-medium">
                        Actions
                      </th>
                    )}
                    {rows?.columns.map((c) => (
                      <th
                        key={c.name}
                        className="cursor-pointer select-none border-b border-gray-200 px-3 py-2 text-left font-medium hover:bg-gray-100"
                        onClick={() => handleSort(c.name)}
                      >
                        <span className="flex items-center gap-1">
                          {c.name}
                          {sortColumn === c.name && <span className="text-[#d80c0c]">{sortDir === 'asc' ? '▲' : '▼'}</span>}
                          <span className="text-[10px] uppercase tracking-wide text-gray-400">{c.dataType}</span>
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td
                        className="px-3 py-6 text-center text-gray-500"
                        colSpan={(rows?.columns.length || 0) + (canEdit && meta?.writable ? 1 : 0)}
                      >
                        Loading…
                      </td>
                    </tr>
                  )}
                  {!loading && rows && rows.rows.length === 0 && (
                    <tr>
                      <td
                        className="px-3 py-6 text-center text-gray-500"
                        colSpan={rows.columns.length + (canEdit && meta?.writable ? 1 : 0)}
                      >
                        No rows
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    rows?.rows.map((row, i) => (
                      <tr key={i} className="even:bg-gray-50 hover:bg-[#fff3f3]/50">
                        {canEdit && meta?.writable && (
                          <td className="border-b border-gray-100 px-3 py-1.5 align-top">
                            <div className="flex gap-2">
                              <button
                                type="button"
                                className="text-[#d80c0c] hover:underline"
                                onClick={() => setEditing({ mode: 'update', row })}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="text-gray-500 hover:text-red-600 hover:underline disabled:opacity-50"
                                disabled={deleting}
                                onClick={() => handleDelete(row)}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        )}
                        {rows.columns.map((c) => (
                          <td
                            key={c.name}
                            className="max-w-[260px] truncate border-b border-gray-100 px-3 py-1.5 align-top font-mono text-xs text-gray-700"
                            title={formatCellTitle(row[c.name])}
                          >
                            {formatCell(row[c.name])}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {rows && rows.total > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
                <div>
                  Page {rows.page} of {totalPages} ({rows.total.toLocaleString()} rows total)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40 hover:bg-gray-50"
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40 hover:bg-gray-50"
                  >
                    Next →
                  </button>
                  <label className="ml-3 text-xs text-gray-500">
                    Rows per page&nbsp;
                    <select
                      value={pageSize}
                      onChange={(e) => {
                        setPageSize(Number(e.target.value));
                        setPage(1);
                      }}
                      className="rounded border border-gray-300 bg-white px-2 py-1 text-sm"
                    >
                      {[25, 50, 100, 200].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {editing && selected && meta && (
        <EditRowDialog
          tableName={selected}
          meta={meta}
          mode={editing.mode}
          row={editing.row}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            // Refresh
            setPage((p) => p);
            dataManagementService
              .listRows(selected, {
                page,
                pageSize,
                sortColumn: sortColumn || undefined,
                sortDir,
                search: search || undefined,
              })
              .then(setRows)
              .catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formatCellTitle(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}
