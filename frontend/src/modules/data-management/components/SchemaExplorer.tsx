import { useEffect, useMemo, useState } from 'react';
import dataManagementService, {
  type SchemaDomain,
  type RowCounts,
  type TableSummary,
} from '../services/dataManagementService';

function formatCount(value: number | null, estimated: boolean, missing?: boolean) {
  if (missing) return '—';
  if (value === null || value === undefined) return '—';
  const formatted = Number(value).toLocaleString();
  return estimated ? `~${formatted}` : formatted;
}

/**
 * Defensive coercion: the backend should always return string[], but if the
 * pg driver ever surfaces a PostgreSQL array literal like `"{a,b}"` we still
 * want to render something rather than crash the entire console.
 */
function asColumnList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v));
  if (value == null) return [];
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const inner = trimmed.slice(1, -1);
      return inner ? inner.split(',').map((s) => s.replace(/^"|"$/g, '')) : [];
    }
    return [value];
  }
  return [String(value)];
}

export default function SchemaExplorer({
  onOpenInBrowser,
  focusedTable,
}: {
  onOpenInBrowser?: (tableName: string) => void;
  /** When set, the explorer auto-selects this table after the initial fetch. */
  focusedTable?: string | null;
}) {
  const [domains, setDomains] = useState<SchemaDomain[]>([]);
  const [counts, setCounts] = useState<RowCounts>({});
  const [recent, setRecent] = useState<Array<{ table: string; lastActivity: string }>>([]);
  const [selected, setSelected] = useState<string | null>(focusedTable ?? null);
  const [summary, setSummary] = useState<TableSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [d, c, r] = await Promise.all([
          dataManagementService.getDomains(),
          dataManagementService.getRowCounts(),
          dataManagementService.getRecentActivity(),
        ]);
        if (cancelled) return;
        setDomains(d);
        setCounts(c);
        setRecent(r);
        if (!selected && d[0]?.tables[0]) {
          setSelected(d[0].tables[0].name);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load schema');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (focusedTable && focusedTable !== selected) {
      setSelected(focusedTable);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedTable]);

  useEffect(() => {
    if (!selected) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        setSummaryLoading(true);
        const s = await dataManagementService.getTable(selected);
        if (!cancelled) setSummary(s);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || `Failed to load ${selected}`);
      } finally {
        if (!cancelled) setSummaryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const recentMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of recent) m.set(r.table, r.lastActivity);
    return m;
  }, [recent]);

  if (loading) return null;

  return (
    <div className="flex flex-col gap-6 px-2 md:flex-row">
      {/* Left: domain tree */}
      <div className="w-full shrink-0 md:w-72">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-500">
          Schema by domain
        </h3>
        <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-2">
          {domains.map((d) => (
            <div key={d.key}>
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-400">
                {d.label}
              </div>
              <ul className="flex flex-col gap-0.5">
                {d.tables.map((t) => {
                  const c = counts[t.name];
                  const active = selected === t.name;
                  return (
                    <li key={t.name}>
                      <button
                        type="button"
                        onClick={() => setSelected(t.name)}
                        className={
                          'flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm transition-colors ' +
                          (active
                            ? 'bg-[#fff3f3] font-medium text-[#d80c0c]'
                            : 'text-gray-700 hover:bg-gray-100')
                        }
                      >
                        <span className="truncate">{t.name}</span>
                        <span className="ml-2 shrink-0 text-xs tabular-nums text-gray-500">
                          {c ? formatCount(c.rowCount, c.estimated, c.missing) : '—'}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {d.missing.length > 0 && (
                  <li className="px-2 py-1 text-xs italic text-gray-400">
                    {d.missing.length} table(s) not yet in DB
                  </li>
                )}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* Right: detail panel */}
      <div className="min-w-0 flex-1">
        {error && (
          <div className="mb-4 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        {!selected && <div className="text-sm text-gray-500">Pick a table to inspect its schema.</div>}
        {selected && summaryLoading && <div className="text-sm text-gray-500">Loading {selected}…</div>}
        {selected && summary && (
          <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-xl font-semibold text-gray-900">{summary.name}</h2>
              <span className="text-xs uppercase tracking-wide text-gray-400">{summary.domain}</span>
              {summary.writable && (
                <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                  Writable
                </span>
              )}
              {summary.importable && (
                <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                  CSV importable
                </span>
              )}
              {recentMap.has(summary.name) && (
                <span className="text-xs text-gray-500">
                  Last activity: {new Date(recentMap.get(summary.name)!).toLocaleString()}
                </span>
              )}
              {onOpenInBrowser && (
                <button
                  type="button"
                  className="ml-auto rounded border border-[#d80c0c] px-3 py-1 text-sm font-medium text-[#d80c0c] hover:bg-[#fff3f3]"
                  onClick={() => onOpenInBrowser(summary.name)}
                >
                  Browse rows →
                </button>
              )}
            </div>

            <SectionTable
              title={`Columns (${summary.columns.length})`}
              headers={['Name', 'Type', 'Nullable', 'Default']}
              rows={summary.columns.map((c) => [
                c.name,
                c.maxLength ? `${c.dataType}(${c.maxLength})` : c.dataType,
                c.nullable ? 'yes' : 'no',
                c.default ?? '',
              ])}
            />

            {summary.primaryKey.length > 0 && (
              <SectionTable
                title="Primary key"
                headers={['Column(s)']}
                rows={[[asColumnList(summary.primaryKey).join(', ')]]}
              />
            )}

            {summary.foreignKeys.length > 0 && (
              <SectionTable
                title={`Foreign keys (${summary.foreignKeys.length})`}
                headers={['Column', 'References']}
                rows={summary.foreignKeys.map((fk) => [
                  fk.column,
                  `${fk.referencesTable}(${fk.referencesColumn})`,
                ])}
              />
            )}

            {summary.uniqueConstraints.length > 0 && (
              <SectionTable
                title={`Unique constraints (${summary.uniqueConstraints.length})`}
                headers={['Name', 'Columns']}
                rows={summary.uniqueConstraints.map((u) => [
                  u.name,
                  asColumnList(u.columns).join(', '),
                ])}
              />
            )}

            {summary.indexes.length > 0 && (
              <SectionTable
                title={`Indexes (${summary.indexes.length})`}
                headers={['Name', 'Definition']}
                rows={summary.indexes.map((idx) => [idx.name, idx.definition])}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SectionTable({
  title,
  headers,
  rows,
}: {
  title: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-gray-700">{title}</h3>
      <div className="overflow-x-auto rounded border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              {headers.map((h) => (
                <th key={h} className="border-b border-gray-200 px-3 py-2 text-left font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className="even:bg-gray-50">
                {row.map((cell, j) => (
                  <td key={j} className="border-b border-gray-100 px-3 py-2 align-top font-mono text-xs text-gray-700">
                    {cell === '' || cell === null || cell === undefined ? (
                      <span className="text-gray-300">—</span>
                    ) : (
                      String(cell)
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td className="px-3 py-3 text-gray-400" colSpan={headers.length}>
                  No entries
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
