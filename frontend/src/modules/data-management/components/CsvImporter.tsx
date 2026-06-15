import { useEffect, useMemo, useState } from 'react';
import { triggerBlobDownload } from '../../../lib/api';
import dataManagementService, {
  type ImportPreview,
} from '../services/dataManagementService';

/** Safe basename for client-generated CSV template downloads (table names are snake_case). */
function toSafeTemplateDownloadName(raw: string | undefined | null): string {
  const base = String(raw ?? 'template')
    .trim()
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 80);
  return `${base || 'template'}.template.csv`;
}

export interface CsvImporterProps {
  canMutate: boolean;
  /** When set, the target table picker is hidden and locked to this name. */
  lockedTable?: string;
  /**
   * Optional column header list used to render a "Download template" button.
   * Produces a header-only CSV the operator can fill in offline.
   */
  columnTemplate?: string[];
  /** Optional short description rendered above the importer card. */
  description?: string;
  /** Optional heading override (defaults to "CSV import"). */
  heading?: string;
}

export default function CsvImporter({
  canMutate,
  lockedTable,
  columnTemplate,
  description,
  heading,
}: CsvImporterProps) {
  const [importable, setImportable] = useState<string[]>([]);
  const [table, setTable] = useState<string>(lockedTable ?? '');
  const [csvText, setCsvText] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [committing, setCommitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [conflict, setConflict] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (lockedTable) {
      setTable(lockedTable);
      setPreview(null);
      setConflict([]);
      setCsvText('');
      return;
    }
    dataManagementService.getDomains().then((doms) => {
      const flat = doms.flatMap((d) => d.tables.filter((t) => t.importable).map((t) => t.name));
      setImportable(flat);
    });
  }, [lockedTable]);

  const fileInputId = useMemo(() => `csv-import-${Math.random().toString(36).slice(2)}`, []);

  function downloadTemplate() {
    if (!columnTemplate || columnTemplate.length === 0) return;
    const csv = `${columnTemplate.join(',')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const tableName = lockedTable || table;
    const allowed =
      lockedTable != null
        ? [lockedTable]
        : importable.length > 0
          ? importable
          : null;
    const baseName =
      allowed != null && tableName && !allowed.includes(tableName) ? 'template' : tableName;
    triggerBlobDownload(blob, toSafeTemplateDownloadName(baseName));
  }

  function handleFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => setCsvText(String(reader.result || ''));
    reader.readAsText(file);
  }

  async function runPreview() {
    setError(null);
    setSuccess(null);
    setPreview(null);
    if (!table) {
      setError('Pick an importable table first');
      return;
    }
    if (!csvText.trim()) {
      setError('CSV is empty');
      return;
    }
    try {
      setPreviewing(true);
      const r = await dataManagementService.previewImport(table, csvText);
      setPreview(r);
      if (r.primaryKey?.length) setConflict(r.primaryKey);
    } catch (e: any) {
      setError(e?.message || 'Preview failed');
    } finally {
      setPreviewing(false);
    }
  }

  async function runCommit() {
    setError(null);
    setSuccess(null);
    if (!table || !csvText.trim()) return;
    if (!confirm(`Import ${preview?.validRows ?? '?'} rows into ${table}?`)) return;
    try {
      setCommitting(true);
      const r = await dataManagementService.commitImport(table, csvText, conflict);
      setSuccess(
        `Imported ${r.validRows.toLocaleString()} rows into ${table} (conflict: ${r.conflictColumns.join(', ')})`
      );
      setPreview(null);
      setCsvText('');
    } catch (e: any) {
      setError(e?.message || 'Commit failed');
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 px-2">
      <div className="rounded border border-gray-200 bg-white p-4">
        <h2 className="mb-1 text-base font-semibold text-gray-900">{heading ?? 'CSV import'}</h2>
        <p className="mb-4 text-sm text-gray-600">
          {description ??
            'Upload a CSV, run a server-side preview to inspect column matches and per-row errors, then commit when the preview looks correct. Only allowlisted tables appear in the picker.'}
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {lockedTable ? (
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-gray-700">Target table</span>
              <div className="flex items-center gap-2">
                <code className="rounded border border-gray-200 bg-gray-50 px-2 py-1.5 font-mono text-xs text-gray-800">
                  {lockedTable}
                </code>
                {columnTemplate && columnTemplate.length > 0 && (
                  <button
                    type="button"
                    onClick={downloadTemplate}
                    className="rounded border border-gray-300 bg-white px-2 py-1 text-xs hover:bg-gray-50"
                    title="Download a header-only CSV template for this table"
                  >
                    Download template
                  </button>
                )}
              </div>
            </label>
          ) : (
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-gray-700">Target table</span>
              <select
                value={table}
                onChange={(e) => {
                  setTable(e.target.value);
                  setPreview(null);
                  setConflict([]);
                }}
                className="rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
              >
                <option value="">Select…</option>
                {importable.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-gray-700">CSV file</span>
            <input
              id={fileInputId}
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
              className="rounded border border-gray-300 bg-white px-2 py-1.5 text-sm"
            />
          </label>
        </div>

        {lockedTable && columnTemplate && columnTemplate.length > 0 && (
          <p className="mt-2 text-xs text-gray-500">
            Expected columns:{' '}
            <code className="font-mono text-[11px] text-gray-700">{columnTemplate.join(', ')}</code>
          </p>
        )}

        <label className="mt-3 flex flex-col gap-1 text-xs">
          <span className="font-medium text-gray-700">CSV text (auto-filled from file)</span>
          <textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="header1,header2,header3&#10;value,value,value"
            className="w-full rounded border border-gray-300 px-2 py-1.5 font-mono text-xs focus:border-[#d80c0c] focus:outline-none"
          />
        </label>

        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={runPreview}
            disabled={previewing || !table || !csvText.trim()}
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
          >
            {previewing ? 'Previewing…' : 'Preview'}
          </button>
          <button
            type="button"
            onClick={runCommit}
            disabled={!preview || preview.invalidRows > 0 || committing || !canMutate}
            className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
            title={
              !canMutate
                ? 'You need FULL access to commit imports'
                : preview && preview.invalidRows > 0
                  ? 'Fix preview errors before committing'
                  : ''
            }
          >
            {committing ? 'Committing…' : 'Commit import'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      )}
      {success && (
        <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {success}
        </div>
      )}

      {preview && (
        <div className="rounded border border-gray-200 bg-white p-4">
          <h3 className="mb-2 text-sm font-semibold text-gray-900">Preview for {preview.table}</h3>
          <dl className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
            <Pair label="Total rows">{preview.totalRows.toLocaleString()}</Pair>
            <Pair label="Valid">{preview.validRows.toLocaleString()}</Pair>
            <Pair label="Invalid">{preview.invalidRows.toLocaleString()}</Pair>
            <Pair label="PK">{preview.primaryKey.join(', ') || '—'}</Pair>
          </dl>

          {preview.skippedColumns.length > 0 && (
            <p className="mb-3 text-xs text-amber-700">
              Skipped CSV columns (not in DB): <code>{preview.skippedColumns.join(', ')}</code>
            </p>
          )}

          {preview.uniqueConstraints.length > 0 && (
            <label className="mb-3 flex flex-col gap-1 text-xs">
              <span className="font-medium text-gray-700">Conflict resolution columns</span>
              <select
                multiple
                value={conflict}
                onChange={(e) =>
                  setConflict(Array.from(e.target.selectedOptions, (o) => o.value))
                }
                className="rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
              >
                {preview.usableColumns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="text-gray-500">
                Defaults to primary key. Hold Cmd/Ctrl to multi-select for composite UNIQUE constraints.
              </span>
            </label>
          )}

          {preview.errors.length > 0 && (
            <details className="mb-3">
              <summary className="cursor-pointer text-sm font-medium text-amber-700">
                {preview.errors.length} row(s) failed type coercion (first 50)
              </summary>
              <div className="mt-2 max-h-48 overflow-auto rounded border border-amber-100 bg-amber-50 p-2 font-mono text-xs">
                {preview.errors.map((e, i) => (
                  <div key={i}>
                    Row {e.rowIndex}: {e.errors.map((er) => `${er.column} ${er.reason}`).join('; ')}
                  </div>
                ))}
              </div>
            </details>
          )}

          {preview.sampleRows.length > 0 && (
            <div className="overflow-x-auto rounded border border-gray-200">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 text-gray-500">
                  <tr>
                    {preview.usableColumns.map((c) => (
                      <th key={c} className="border-b border-gray-200 px-2 py-1 text-left font-medium">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.sampleRows.map((row, i) => (
                    <tr key={i} className="even:bg-gray-50">
                      {preview.usableColumns.map((c) => (
                        <td key={c} className="border-b border-gray-100 px-2 py-1 font-mono text-[11px]">
                          {row[c] === null || row[c] === undefined
                            ? '—'
                            : typeof row[c] === 'object'
                              ? JSON.stringify(row[c])
                              : String(row[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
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
