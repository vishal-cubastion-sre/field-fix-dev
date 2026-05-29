import { useEffect, useState } from 'react';
import dataManagementService from '../services/dataManagementService';

type Mapping = Awaited<ReturnType<typeof dataManagementService.listMappings>>[number];
type MappingDetail = Awaited<ReturnType<typeof dataManagementService.getMapping>>;
type MappingField = MappingDetail['fields'][number];

type Run = Awaited<ReturnType<typeof dataManagementService.listRuns>>[number];

const TRANSFORM_TYPES = ['direct', 'rename', 'concat', 'split', 'lookup', 'default', 'constant'] as const;

export default function MigrationMapper({ canMutate }: { canMutate: boolean }) {
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [selectedId, setSelectedId] = useState<number | 'new' | null>(null);
  const [detail, setDetail] = useState<MappingDetail | null>(null);
  const [allowedTables, setAllowedTables] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [runs, setRuns] = useState<Run[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    refreshMappings();
    dataManagementService.getDomains().then((doms) => {
      setAllowedTables(doms.flatMap((d) => d.tables.map((t) => t.name)));
    });
  }, []);

  async function refreshMappings() {
    try {
      const ms = await dataManagementService.listMappings();
      setMappings(ms);
    } catch (e: any) {
      setError(e?.message || 'Failed to load mappings');
    }
  }

  useEffect(() => {
    if (selectedId === null || selectedId === 'new') {
      setDetail(null);
      setRuns([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [d, r] = await Promise.all([
          dataManagementService.getMapping(selectedId),
          dataManagementService.listRuns(selectedId),
        ]);
        if (!cancelled) {
          setDetail(d);
          setRuns(r);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load mapping');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  function startNewMapping() {
    setSelectedId('new');
    setDetail({
      id: 0,
      name: '',
      description: null,
      source_type: 'csv_staging',
      source_ref: null,
      target_table: '',
      is_active: true,
      created_at: '',
      updated_at: '',
      fields: [],
    } as unknown as MappingDetail);
    setCsvText('');
  }

  async function saveMapping() {
    if (!detail) return;
    if (!detail.name || !detail.target_table) {
      setError('Name and target table are required');
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      setCreating(true);
      const payload = {
        name: detail.name,
        description: detail.description,
        sourceType: detail.source_type,
        sourceRef: detail.source_ref,
        targetTable: detail.target_table,
        isActive: detail.is_active,
        fields: detail.fields.map((f) => ({
          source_field: f.source_field,
          target_field: f.target_field,
          transform_type: f.transform_type,
          transform_config: f.transform_config,
          is_required: f.is_required,
          default_value: f.default_value,
          lookup_table: f.lookup_table,
          lookup_key: f.lookup_key,
          lookup_value: f.lookup_value,
        })),
      };
      if (selectedId === 'new') {
        const created = (await dataManagementService.createMapping(payload)) as MappingDetail;
        setSuccess('Mapping created');
        await refreshMappings();
        setSelectedId(created.id);
      } else if (typeof selectedId === 'number') {
        await dataManagementService.updateMapping(selectedId, payload);
        setSuccess('Mapping saved');
        await refreshMappings();
        const r = await dataManagementService.getMapping(selectedId);
        setDetail(r);
      }
    } catch (e: any) {
      setError(e?.message || 'Save failed');
    } finally {
      setCreating(false);
    }
  }

  async function deleteMapping() {
    if (typeof selectedId !== 'number') return;
    if (!confirm('Delete this mapping and all its run history?')) return;
    try {
      await dataManagementService.deleteMapping(selectedId);
      setSelectedId(null);
      setDetail(null);
      setRuns([]);
      await refreshMappings();
    } catch (e: any) {
      setError(e?.message || 'Delete failed');
    }
  }

  async function executeRun(dryRun: boolean) {
    if (typeof selectedId !== 'number') return;
    setError(null);
    setSuccess(null);
    try {
      setRunning(true);
      const r = await dataManagementService.executeRun({
        mappingId: selectedId,
        csvText,
        dryRun,
      });
      setSuccess(
        `${dryRun ? 'Dry run' : 'Run'} ${r.runId}: ${r.validRows} valid / ${r.errorRows} errors / ${r.insertedRows} inserted`
      );
      const newRuns = await dataManagementService.listRuns(selectedId);
      setRuns(newRuns);
    } catch (e: any) {
      setError(e?.message || 'Run failed');
    } finally {
      setRunning(false);
    }
  }

  function updateField(index: number, patch: Partial<MappingField>) {
    if (!detail) return;
    const fields = detail.fields.map((f, i) => (i === index ? { ...f, ...patch } : f));
    setDetail({ ...detail, fields });
  }

  function addField() {
    if (!detail) return;
    const fields: MappingField[] = [
      ...detail.fields,
      {
        id: 0,
        mapping_id: detail.id,
        source_field: '',
        target_field: '',
        transform_type: 'direct',
        transform_config: null,
        is_required: false,
        default_value: null,
        lookup_table: null,
        lookup_key: null,
        lookup_value: null,
      },
    ];
    setDetail({ ...detail, fields });
  }

  function removeField(index: number) {
    if (!detail) return;
    const fields = detail.fields.filter((_, i) => i !== index);
    setDetail({ ...detail, fields });
  }

  return (
    <div className="flex flex-col gap-6 px-2 lg:flex-row">
      <div className="w-full shrink-0 lg:w-72">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-gray-500">Mappings</h3>
          <button
            type="button"
            onClick={startNewMapping}
            disabled={!canMutate}
            className="rounded bg-[#d80c0c] px-2 py-1 text-xs font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
          >
            + New
          </button>
        </div>
        <ul className="flex flex-col gap-1">
          {mappings.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={
                  'flex w-full flex-col rounded px-2 py-1.5 text-left text-sm transition-colors ' +
                  (selectedId === m.id ? 'bg-[#fff3f3] text-[#d80c0c]' : 'text-gray-700 hover:bg-gray-100')
                }
              >
                <span className="font-medium">{m.name}</span>
                <span className="text-xs text-gray-500">
                  {m.source_type} → {m.target_table} ({m.field_count} fields)
                </span>
              </button>
            </li>
          ))}
          {mappings.length === 0 && (
            <li className="text-xs italic text-gray-400">No mappings yet — click “+ New”.</li>
          )}
        </ul>
      </div>

      <div className="min-w-0 flex-1">
        {error && (
          <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-3 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            {success}
          </div>
        )}
        {selectedId === null && (
          <div className="rounded border border-dashed border-gray-300 px-4 py-12 text-center text-sm text-gray-500">
            Pick a mapping or create one to begin.
          </div>
        )}
        {detail && (
          <div className="flex flex-col gap-6">
            <section className="rounded border border-gray-200 bg-white p-4">
              <h3 className="mb-3 text-sm font-semibold text-gray-900">Mapping settings</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FieldLabel label="Name" required>
                  <input
                    type="text"
                    value={detail.name}
                    onChange={(e) => setDetail({ ...detail, name: e.target.value })}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  />
                </FieldLabel>
                <FieldLabel label="Target table" required>
                  <select
                    value={detail.target_table}
                    onChange={(e) => setDetail({ ...detail, target_table: e.target.value })}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  >
                    <option value="">Select…</option>
                    {allowedTables.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </FieldLabel>
                <FieldLabel label="Source type">
                  <select
                    value={detail.source_type}
                    onChange={(e) => setDetail({ ...detail, source_type: e.target.value })}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  >
                    <option value="csv_staging">CSV staging</option>
                    <option value="legacy_db">Legacy DB</option>
                  </select>
                </FieldLabel>
                <FieldLabel label="Source reference">
                  <input
                    type="text"
                    value={detail.source_ref || ''}
                    onChange={(e) => setDetail({ ...detail, source_ref: e.target.value })}
                    placeholder="CSV filename or legacy table name"
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  />
                </FieldLabel>
                <FieldLabel label="Description" className="sm:col-span-2">
                  <textarea
                    rows={2}
                    value={detail.description || ''}
                    onChange={(e) => setDetail({ ...detail, description: e.target.value })}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm focus:border-[#d80c0c] focus:outline-none"
                  />
                </FieldLabel>
              </div>
            </section>

            <section className="rounded border border-gray-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-900">Field mapping ({detail.fields.length})</h3>
                <button
                  type="button"
                  onClick={addField}
                  className="rounded border border-gray-300 bg-white px-2 py-1 text-xs hover:bg-gray-50"
                  disabled={!canMutate}
                >
                  + Add field
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Source field</th>
                      <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Target field</th>
                      <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Transform</th>
                      <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Required</th>
                      <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Default</th>
                      <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Lookup</th>
                      <th className="border-b border-gray-200 px-2 py-1" />
                    </tr>
                  </thead>
                  <tbody>
                    {detail.fields.map((f, i) => (
                      <tr key={i}>
                        <td className="border-b border-gray-100 px-1 py-1">
                          <input
                            type="text"
                            value={f.source_field || ''}
                            onChange={(e) => updateField(i, { source_field: e.target.value })}
                            className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                          />
                        </td>
                        <td className="border-b border-gray-100 px-1 py-1">
                          <input
                            type="text"
                            value={f.target_field}
                            onChange={(e) => updateField(i, { target_field: e.target.value })}
                            className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                          />
                        </td>
                        <td className="border-b border-gray-100 px-1 py-1">
                          <select
                            value={f.transform_type}
                            onChange={(e) => updateField(i, { transform_type: e.target.value })}
                            className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                          >
                            {TRANSFORM_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="border-b border-gray-100 px-1 py-1 text-center">
                          <input
                            type="checkbox"
                            checked={!!f.is_required}
                            onChange={(e) => updateField(i, { is_required: e.target.checked })}
                          />
                        </td>
                        <td className="border-b border-gray-100 px-1 py-1">
                          <input
                            type="text"
                            value={f.default_value || ''}
                            onChange={(e) => updateField(i, { default_value: e.target.value })}
                            className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                          />
                        </td>
                        <td className="border-b border-gray-100 px-1 py-1">
                          {f.transform_type === 'lookup' ? (
                            <div className="flex flex-col gap-1">
                              <select
                                value={f.lookup_table || ''}
                                onChange={(e) => updateField(i, { lookup_table: e.target.value })}
                                className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                              >
                                <option value="">table…</option>
                                {allowedTables.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={f.lookup_key || ''}
                                onChange={(e) => updateField(i, { lookup_key: e.target.value })}
                                placeholder="key col"
                                className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                              />
                              <input
                                type="text"
                                value={f.lookup_value || ''}
                                onChange={(e) => updateField(i, { lookup_value: e.target.value })}
                                placeholder="value col"
                                className="w-full rounded border border-gray-200 px-1.5 py-1 text-xs"
                              />
                            </div>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className="border-b border-gray-100 px-1 py-1 text-right">
                          <button
                            type="button"
                            onClick={() => removeField(i)}
                            className="text-xs text-gray-500 hover:text-red-600"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                    {detail.fields.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-2 py-3 text-center text-gray-400">
                          No field mappings — click “+ Add field”
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={saveMapping}
                  disabled={!canMutate || creating}
                  className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
                >
                  {creating ? 'Saving…' : selectedId === 'new' ? 'Create mapping' : 'Save mapping'}
                </button>
                {typeof selectedId === 'number' && (
                  <button
                    type="button"
                    onClick={deleteMapping}
                    disabled={!canMutate}
                    className="rounded border border-red-300 bg-white px-3 py-1.5 text-sm text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Delete
                  </button>
                )}
              </div>
            </section>

            {typeof selectedId === 'number' && (
              <section className="rounded border border-gray-200 bg-white p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">Run migration</h3>
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-medium text-gray-700">Source CSV (mapped as <code>source_field</code> → <code>target_field</code>)</span>
                  <textarea
                    rows={6}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    className="w-full rounded border border-gray-300 px-2 py-1.5 font-mono text-xs focus:border-[#d80c0c] focus:outline-none"
                  />
                </label>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => executeRun(true)}
                    disabled={running || !csvText.trim()}
                    className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-50"
                  >
                    {running ? 'Running…' : 'Dry run'}
                  </button>
                  <button
                    type="button"
                    onClick={() => executeRun(false)}
                    disabled={running || !csvText.trim() || !canMutate}
                    className="rounded bg-[#d80c0c] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#b30000] disabled:opacity-50"
                  >
                    {running ? 'Running…' : 'Execute'}
                  </button>
                </div>

                <h4 className="mt-5 mb-2 text-sm font-semibold text-gray-700">Run history</h4>
                <RunsTable runs={runs} />
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function FieldLabel({
  label,
  children,
  required,
  className,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
  className?: string;
}) {
  return (
    <label className={`flex flex-col gap-1 text-xs ${className ?? ''}`}>
      <span className="font-medium text-gray-700">
        {label}
        {required && <span className="ml-1 text-[#d80c0c]">*</span>}
      </span>
      {children}
    </label>
  );
}

function RunsTable({ runs }: { runs: Run[] }) {
  if (runs.length === 0) {
    return <p className="text-xs italic text-gray-400">No runs yet</p>;
  }
  return (
    <div className="overflow-x-auto rounded border border-gray-200">
      <table className="w-full text-xs">
        <thead className="bg-gray-50 text-gray-500">
          <tr>
            <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Run</th>
            <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Started</th>
            <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Mode</th>
            <th className="border-b border-gray-200 px-2 py-1 text-left font-medium">Status</th>
            <th className="border-b border-gray-200 px-2 py-1 text-right font-medium">Source</th>
            <th className="border-b border-gray-200 px-2 py-1 text-right font-medium">Valid</th>
            <th className="border-b border-gray-200 px-2 py-1 text-right font-medium">Errors</th>
            <th className="border-b border-gray-200 px-2 py-1 text-right font-medium">Inserted</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="even:bg-gray-50">
              <td className="border-b border-gray-100 px-2 py-1 font-mono">{r.id}</td>
              <td className="border-b border-gray-100 px-2 py-1">
                {new Date(r.started_at).toLocaleString()}
              </td>
              <td className="border-b border-gray-100 px-2 py-1">{r.dry_run ? 'dry run' : 'execute'}</td>
              <td className="border-b border-gray-100 px-2 py-1">{r.status}</td>
              <td className="border-b border-gray-100 px-2 py-1 text-right tabular-nums">
                {r.total_source_rows ?? '—'}
              </td>
              <td className="border-b border-gray-100 px-2 py-1 text-right tabular-nums">{r.rows_valid ?? '—'}</td>
              <td className="border-b border-gray-100 px-2 py-1 text-right tabular-nums">{r.rows_error ?? '—'}</td>
              <td className="border-b border-gray-100 px-2 py-1 text-right tabular-nums">{r.rows_inserted ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
