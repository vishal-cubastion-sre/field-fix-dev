import { useEffect, useMemo, useState } from 'react';
import dataManagementService, {
  type TableSummary,
} from '../services/dataManagementService';

type Props = {
  tableName: string;
  meta: TableSummary;
  mode: 'create' | 'update';
  row: Record<string, unknown> | null;
  onClose: () => void;
  onSaved: () => void;
};

/** Columns we never want the user to fill manually. */
const HIDDEN_COLUMNS = new Set(['created_at', 'updated_at']);

function isJsonColumn(dataType: string) {
  return dataType === 'json' || dataType === 'jsonb';
}

function isBooleanColumn(dataType: string) {
  return dataType === 'boolean';
}

function isNumericColumn(dataType: string) {
  return [
    'integer',
    'bigint',
    'smallint',
    'numeric',
    'double precision',
    'real',
  ].includes(dataType);
}

export default function EditRowDialog({ tableName, meta, mode, row, onClose, onSaved }: Props) {
  const editable = useMemo(
    () =>
      meta.columns.filter((c) => {
        if (HIDDEN_COLUMNS.has(c.name)) return false;
        // For UPDATE allow editing of all non-PK, non-serial columns.
        if (mode === 'update' && meta.primaryKey.includes(c.name)) return false;
        // Hide bigserial-style PKs on insert (let DB assign).
        if (mode === 'create' && c.default && c.default.startsWith('nextval')) return false;
        return true;
      }),
    [meta, mode]
  );

  const [values, setValues] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const c of editable) {
      const v = row ? row[c.name] : undefined;
      if (v === null || v === undefined) out[c.name] = '';
      else if (typeof v === 'object') out[c.name] = JSON.stringify(v);
      else out[c.name] = String(v);
    }
    return out;
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function buildPayload(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const c of editable) {
      const raw = values[c.name];
      if (raw === '' || raw === undefined) {
        if (mode === 'update') {
          out[c.name] = null;
        }
        continue;
      }
      if (isBooleanColumn(c.dataType)) {
        const s = raw.toLowerCase();
        out[c.name] = ['true', 't', '1', 'y', 'yes'].includes(s);
      } else if (isNumericColumn(c.dataType)) {
        const n = Number(raw);
        if (!Number.isFinite(n)) throw new Error(`${c.name}: not a valid number`);
        out[c.name] = n;
      } else if (isJsonColumn(c.dataType)) {
        try {
          JSON.parse(raw);
          out[c.name] = raw;
        } catch {
          throw new Error(`${c.name}: not valid JSON`);
        }
      } else {
        out[c.name] = raw;
      }
    }
    return out;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      setSubmitting(true);
      const payload = buildPayload();
      if (mode === 'create') {
        await dataManagementService.createRow(tableName, payload);
      } else if (row) {
        if (meta.primaryKey.length === 0) {
          throw new Error('Table has no primary key — cannot update');
        }
        const pk =
          meta.primaryKey.length === 1
            ? String(row[meta.primaryKey[0]])
            : meta.primaryKey.map((c) => String(row[c])).join('|');
        await dataManagementService.updateRow(tableName, pk, payload);
      }
      onSaved();
    } catch (e: any) {
      setError(e?.message || 'Save failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <div>
            <h3 className="text-base font-semibold text-gray-900">
              {mode === 'create' ? 'Create row' : 'Edit row'} in {tableName}
            </h3>
            <p className="text-xs text-gray-500">
              Audited as {mode === 'create' ? 'INSERT' : 'UPDATE'} in <code>data_change_audit</code>
            </p>
          </div>
          <button
            type="button"
            className="text-gray-500 hover:text-gray-900"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <div className="grid grid-cols-1 gap-3 overflow-y-auto px-5 py-4 sm:grid-cols-2">
          {editable.map((c) => {
            const v = values[c.name] ?? '';
            const id = `dm-edit-${c.name}`;
            const widget =
              isJsonColumn(c.dataType) ? (
                <textarea
                  id={id}
                  rows={3}
                  className="w-full rounded border border-gray-300 px-2 py-1.5 font-mono text-xs focus:border-[#d80c0c] focus:outline-none"
                  value={v}
                  onChange={(e) => setValues((s) => ({ ...s, [c.name]: e.target.value }))}
                />
              ) : isBooleanColumn(c.dataType) ? (
                <select
                  id={id}
                  className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  value={v}
                  onChange={(e) => setValues((s) => ({ ...s, [c.name]: e.target.value }))}
                >
                  <option value="">—</option>
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              ) : (
                <input
                  id={id}
                  type={isNumericColumn(c.dataType) ? 'number' : 'text'}
                  step="any"
                  className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  value={v}
                  onChange={(e) => setValues((s) => ({ ...s, [c.name]: e.target.value }))}
                />
              );
            return (
              <label key={c.name} htmlFor={id} className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-gray-700">
                  {c.name}
                  <span className="ml-2 font-normal text-gray-400">{c.dataType}</span>
                  {!c.nullable && <span className="ml-1 text-[#d80c0c]">*</span>}
                </span>
                {widget}
              </label>
            );
          })}
        </div>

        {error && (
          <div className="border-t border-red-100 bg-red-50 px-5 py-2 text-sm text-red-700">{error}</div>
        )}

        <footer className="flex items-center justify-end gap-2 border-t border-gray-200 px-5 py-3">
          <button
            type="button"
            className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
            disabled={submitting}
          >
            {submitting ? 'Saving…' : mode === 'create' ? 'Create' : 'Save changes'}
          </button>
        </footer>
      </form>
    </div>
  );
}
