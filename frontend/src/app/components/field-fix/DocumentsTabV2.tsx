import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  RefreshCw,
  FileText,
  FileSpreadsheet,
  History,
  Loader2,
  Globe2,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import {
  api,
  type DocumentScopesResponse,
  type FieldFixDocument,
  type DocumentHistoryEntry,
} from '../../../lib/api';
import { useTranslation } from 'react-i18next';

type DocType = 'cover_letter' | 'work_order' | 'vin_list';

interface DocumentsTabV2Props {
  fieldFixId: string;
  forceRegionId?: string | null;
  defaultFlow?: 'QM' | 'CS';
  canGenerate?: boolean;
}

interface ScopeKey {
  flow: 'QM' | 'CS';
  isGlobal?: boolean;
  region_id?: string | null;
  region_code?: string | null;
  region_name?: string | null;
  country_names: string[];
  vin_count: number;
}

const DOC_TYPES: DocType[] = ['cover_letter', 'work_order', 'vin_list'];

const DOC_LABEL_KEY: Record<DocType, string> = {
  cover_letter: 'documents.types.coverLetter',
  work_order: 'documents.types.workOrder',
  vin_list: 'documents.types.vinList',
};

const DOC_FALLBACK_LABEL: Record<DocType, string> = {
  cover_letter: 'Cover letter',
  work_order: 'Work order',
  vin_list: 'VIN list',
};

function iconForType(t: DocType) {
  return t === 'cover_letter' ? <FileText className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />;
}

function scopeCardKey(scope: ScopeKey): string {
  if (scope.isGlobal) return `${scope.flow}-global`;
  return `${scope.flow}-${scope.region_id || 'all'}`;
}

function aggregateQmScope(scopes: DocumentScopesResponse | null): ScopeKey {
  const field = scopes?.qm_field;
  if (field) {
    return {
      flow: 'QM',
      isGlobal: true,
      country_names: field.country_names || [],
      vin_count: field.vin_count || 0,
    };
  }
  const qm = scopes?.qm || [];
  const countrySet = new Set<string>();
  let vinCount = 0;
  for (const s of qm) {
    vinCount += s.vin_count || 0;
    for (const c of s.country_names || []) {
      const name = String(c || '').trim();
      if (name) countrySet.add(name);
    }
  }
  return {
    flow: 'QM',
    isGlobal: true,
    country_names: [...countrySet].sort((a, b) => a.localeCompare(b)),
    vin_count: vinCount,
  };
}

export function DocumentsTabV2({
  fieldFixId,
  forceRegionId,
  defaultFlow = 'QM',
  canGenerate = true,
}: DocumentsTabV2Props) {
  const { t } = useTranslation();
  const [scopes, setScopes] = useState<DocumentScopesResponse | null>(null);
  const [documents, setDocuments] = useState<FieldFixDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [historyDoc, setHistoryDoc] = useState<FieldFixDocument | null>(null);
  const [history, setHistory] = useState<DocumentHistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, d] = await Promise.all([
        api.fieldFixes.getDocumentScopes(fieldFixId),
        api.fieldFixes.listDocuments(fieldFixId, { regionId: forceRegionId || null }),
      ]);
      setScopes(s);
      setDocuments(Array.isArray(d) ? d : []);
    } catch (e) {
      setError((e as Error).message || 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [fieldFixId, forceRegionId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const qmScope = useMemo(() => aggregateQmScope(scopes), [scopes]);

  const csCards: ScopeKey[] = useMemo(() => {
    if (!scopes || defaultFlow !== 'CS') return [];
    return (scopes.cs || [])
      .filter((s) => !forceRegionId || s.region_id === forceRegionId)
      .map((s) => ({
        flow: 'CS' as const,
        region_id: s.region_id || null,
        region_code: s.region_code || null,
        region_name: s.region_name || null,
        country_names: s.country_names || [],
        vin_count: s.vin_count,
      }));
  }, [scopes, defaultFlow, forceRegionId]);

  const findDoc = useCallback(
    (scope: ScopeKey, type: DocType): FieldFixDocument | undefined => {
      return documents.find((d) => {
        if (d.document_type !== type) return false;
        if (d.status && d.status !== 'active') return false;
        if (scope.flow === 'CS') {
          return (
            (d.region_id || null) === (scope.region_id || null) &&
            !d.wsc_bucket_id
          );
        }
        if (scope.isGlobal) {
          return !d.region_id && !d.wsc_bucket_id;
        }
        return false;
      });
    },
    [documents],
  );

  const handleGenerate = useCallback(
    async (scope: ScopeKey, types: DocType[], regenerate: boolean) => {
      const key = `${scopeCardKey(scope)}-${types.join(',')}`;
      setGenerating((g) => ({ ...g, [key]: true }));
      setError(null);
      try {
        await api.fieldFixes.generateDocuments(fieldFixId, {
          types,
          scope: scope.flow,
          region_id: scope.flow === 'CS' ? scope.region_id || null : null,
          regenerate,
        });
        await refresh();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setGenerating((g) => {
          const next = { ...g };
          delete next[key];
          return next;
        });
      }
    },
    [fieldFixId, refresh],
  );

  const handleDownload = useCallback(async (doc: FieldFixDocument) => {
    try {
      const url = `${(window as { _env_?: { VITE_API_URL?: string } })._env_?.VITE_API_URL || import.meta.env.VITE_API_URL || ''}/api/field-fixes/${fieldFixId}/documents/by-id/${doc.id}/download`;
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : { },
      });
      if (!res.ok) throw new Error('Download failed');
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = doc.file_name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [fieldFixId]);

  const openHistory = useCallback(async (doc: FieldFixDocument) => {
    setHistoryDoc(doc);
    setHistoryLoading(true);
    setHistory([]);
    try {
      const rows = await api.fieldFixes.getDocumentHistory(fieldFixId, doc.id);
      setHistory(rows);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setHistoryLoading(false);
    }
  }, [fieldFixId]);

  const renderScopeCard = (scope: ScopeKey, docTypes: DocType[]) => {
    const isQmGlobal = scope.flow === 'QM' && scope.isGlobal;
    const label = isQmGlobal
      ? t('documents.sections.qmDocuments', 'QM documents')
      : `${scope.region_name || scope.region_code} (${scope.country_names.length || 0} ${t('documents.countriesShort', 'countries')})`;
    const cardKey = scopeCardKey(scope);
    const showRegenerateAll = docTypes.length > 1;

    return (
      <Card key={cardKey} className="overflow-hidden">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                {isQmGlobal ? (
                  <FileText className="h-4 w-4 text-slate-600" />
                ) : (
                  <Globe2 className="h-4 w-4 text-blue-600" />
                )}
                {label}
              </CardTitle>
              {isQmGlobal ? (
                <CardDescription className="mt-1">
                  <Badge variant="outline" className="mr-2">
                    QM
                  </Badge>
                  {scope.vin_count > 0
                    ? `${scope.vin_count} ${t('documents.vinsLabel', 'VINs')}`
                    : t('documents.qmFieldDocsEmpty', 'Upload and map VINs to countries to populate work order and VIN list counts.')}
                  <span className="mt-1 block text-slate-500">
                    {t(
                      'documents.qmDocumentsDesc',
                      'Cover letter, work order, and VIN list for this field fix',
                    )}
                  </span>
                </CardDescription>
              ) : (
                <CardDescription className="mt-1">
                  <Badge variant="outline" className="mr-2">
                    {scope.flow}
                  </Badge>
                  {scope.vin_count} {t('documents.vinsLabel', 'VINs')}
                </CardDescription>
              )}
            </div>
            {canGenerate && showRegenerateAll ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleGenerate(scope, docTypes, true)}
                disabled={Boolean(generating[`${cardKey}-${docTypes.join(',')}`])}
              >
                <RefreshCw className="mr-1.5 h-4 w-4" />
                {t('documents.regenerateAll', 'Regenerate all')}
              </Button>
            ) : null}
          </div>
          {(isQmGlobal || scope.flow === 'CS') && scope.country_names.length > 0 ? (
            <p className="mt-1 text-xs text-slate-500">{scope.country_names.join(', ')}</p>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-2 pt-0">
          {docTypes.map((type) => {
            const doc = findDoc(scope, type);
            const busyKey = `${cardKey}-${type}`;
            const busy = Boolean(generating[busyKey]);
            return (
              <div
                key={type}
                className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
              >
                {iconForType(type)}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-800">
                    {t(DOC_LABEL_KEY[type], DOC_FALLBACK_LABEL[type])}
                  </div>
                  {doc ? (
                    <div className="truncate text-xs text-slate-500">
                      v{doc.version || 1} · {doc.file_name}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400">
                      {t('documents.notGenerated', 'Not generated yet')}
                    </div>
                  )}
                </div>
                <div className="flex flex-shrink-0 gap-1">
                  {doc ? (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDownload(doc)}
                        title={t('documents.actions.download', 'Download')}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openHistory(doc)}
                        title={t('documents.actions.history', 'History')}
                      >
                        <History className="h-4 w-4" />
                      </Button>
                      {canGenerate ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleGenerate(scope, [type], true)}
                          disabled={busy}
                          title={t('documents.actions.regenerate', 'Regenerate')}
                        >
                          {busy ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <RefreshCw className="h-4 w-4" />
                          )}
                        </Button>
                      ) : null}
                    </>
                  ) : canGenerate ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleGenerate(scope, [type], false)}
                      disabled={busy}
                    >
                      {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                      {t('documents.generate', 'Generate')}
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {t('documents.loading', 'Loading documents…')}
      </div>
    );
  }

  if (error && documents.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 py-6 text-sm text-red-600">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </CardContent>
      </Card>
    );
  }

  if (defaultFlow === 'CS' && csCards.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-sm text-slate-500">
          <FileText className="h-8 w-8 opacity-50" />
          <span>
            {t('documents.empty.cs', 'No CS regions resolved from this field fix\'s VINs yet.')}
          </span>
          <Button variant="outline" size="sm" onClick={refresh}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            {t('common.refresh', 'Refresh')}
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div className="flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      ) : null}

      {defaultFlow === 'QM' ? (
        <div className="max-w-xl">
          {renderScopeCard(qmScope, DOC_TYPES)}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {csCards.map((scope) => renderScopeCard(scope, DOC_TYPES))}
        </div>
      )}

      <Sheet open={Boolean(historyDoc)} onOpenChange={(open) => !open && setHistoryDoc(null)}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{t('documents.history.title', 'Document history')}</SheetTitle>
            <SheetDescription className="break-all">
              {historyDoc?.file_name}
            </SheetDescription>
          </SheetHeader>
          <div className="mt-4">
            {historyLoading ? (
              <div className="flex items-center text-sm text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                {t('common.loading', 'Loading…')}
              </div>
            ) : history.length === 0 ? (
              <p className="text-sm text-slate-500">
                {t('documents.history.empty', 'No history yet.')}
              </p>
            ) : (
              <ol className="space-y-3">
                {history.map((h) => (
                  <li key={h.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline">{h.action}</Badge>
                      <span className="text-xs text-slate-500">
                        {new Date(h.created_at).toLocaleString()}
                      </span>
                      {h.version != null ? (
                        <span className="text-xs text-slate-500">v{h.version}</span>
                      ) : null}
                    </div>
                    <div className="mt-1 text-slate-700">
                      {h.actor_name || h.actor_email || h.actor_role || t('documents.history.system', 'System')}
                    </div>
                    {h.remarks ? (
                      <p className="mt-1 text-xs text-slate-500">{h.remarks}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default DocumentsTabV2;
