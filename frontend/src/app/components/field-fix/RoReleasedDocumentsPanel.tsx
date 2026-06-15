import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Dialog, DialogContent } from '../ui/dialog';
import { api, type FieldFixDocument } from '../../../lib/api';
import { useTranslation } from 'react-i18next';
import { cn } from '../ui/utils';
import { DocumentPreview } from './DocumentPreview';
import { DOCUMENT_PREVIEW_DIALOG_CONTENT_CLASS } from './documentPreviewDialogClasses';
import type { WorkProcedure } from './WorkProceduresTable';

type CoreDocType = 'cover_letter' | 'work_order' | 'vin_list';

const CORE_TYPES: CoreDocType[] = ['cover_letter', 'work_order', 'vin_list'];

const TYPE_LABEL_KEY: Record<CoreDocType, string> = {
  cover_letter: 'fieldFix.coverLetter',
  work_order: 'fieldFix.workOrder',
  vin_list: 'documents.types.vinList',
};

const TYPE_FALLBACK: Record<CoreDocType, string> = {
  cover_letter: 'Cover letter',
  work_order: 'Work order',
  vin_list: 'VIN list',
};

export interface RoReleasedDocumentsPreviewData {
  name: string;
  wscCode?: string;
  ffQmCodeNumber?: string;
  regionName?: string;
  regionCode?: string;
  vehicleCategory?: string;
  vehicleModelName?: string;
  aggregateName?: string;
  laborHours?: number | string;
  totalVINs?: number;
  budgetAllocated?: number | string;
  cftNumber?: string;
  cftType?: string;
  workSummary?: string;
  workDescription?: string;
  qmReleaseDate?: string;
  targetEndDate?: string;
  campaignType?: string;
  mftbcAccountingOrder?: string;
}

function isActiveDoc(d: FieldFixDocument): boolean {
  return !d.status || d.status === 'active';
}

function isQmDoc(d: FieldFixDocument, regionId: string): boolean {
  if (d.document_type === 'qm_additional') return true;
  if (d.document_type === 'region_additional') return false;
  if (d.region_id && String(d.region_id) === String(regionId)) return false;
  if (CORE_TYPES.includes(d.document_type as CoreDocType)) {
    return !d.region_id || Boolean(d.wsc_bucket_id);
  }
  return false;
}

function isCsDoc(d: FieldFixDocument, regionId: string): boolean {
  if (d.document_type === 'region_additional') {
    return Boolean(d.region_id) && String(d.region_id) === String(regionId);
  }
  if (d.document_type === 'qm_additional') return false;
  if (CORE_TYPES.includes(d.document_type as CoreDocType)) {
    return Boolean(d.region_id) && String(d.region_id) === String(regionId);
  }
  return false;
}

function iconForType(type: string) {
  return type === 'cover_letter' ? (
    <FileText className="h-4 w-4 shrink-0 text-slate-500" />
  ) : (
    <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-500" />
  );
}

export interface RoReleasedDocumentsPanelProps {
  fieldFixId: string;
  regionId: string;
  roRegionId?: string | null;
  portalRole?: 'ro' | 'gd';
  previewData: RoReleasedDocumentsPreviewData;
  procedures?: WorkProcedure[];
}

type PreviewTarget = {
  doc: FieldFixDocument;
  flow: 'QM' | 'CS';
};

function DocumentRow({
  label,
  doc,
  downloading,
  onDownload,
  onPreview,
}: {
  label: string;
  doc: FieldFixDocument;
  downloading: boolean;
  onDownload: () => void;
  onPreview: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {iconForType(doc.document_type)}
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-800">{label}</p>
          <p className="truncate text-xs text-slate-500 mt-0.5">
            {doc.file_name}
            {doc.version ? ` · v${doc.version}` : ''}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline" size="sm" className="border-slate-200" onClick={onPreview}>
          <Eye className="h-4 w-4 mr-2" />
          {t('documents.preview', 'Preview')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="border-slate-200"
          disabled={downloading}
          onClick={onDownload}
        >
          {downloading ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
          ) : (
            <Download className="h-4 w-4 mr-2" />
          )}
          {t('fieldFix.detailDownload', 'Download')}
        </Button>
      </div>
    </div>
  );
}

function AdditionalRows({
  docs,
  downloadingId,
  onDownload,
  onPreview,
}: {
  docs: FieldFixDocument[];
  downloadingId: string | null;
  onDownload: (doc: FieldFixDocument) => void;
  onPreview: (doc: FieldFixDocument, flow: 'QM' | 'CS') => void;
}) {
  if (docs.length === 0) return null;
  return (
    <div className="space-y-2 pt-1">
      {docs.map((doc) => (
        <DocumentRow
          key={doc.id}
          label={doc.file_name || 'Additional document'}
          doc={doc}
          downloading={downloadingId === doc.id}
          onDownload={() => onDownload(doc)}
          onPreview={() => onPreview(doc, 'QM')}
        />
      ))}
    </div>
  );
}

export function RoReleasedDocumentsPanel({
  fieldFixId,
  regionId,
  roRegionId = null,
  portalRole = 'ro',
  previewData,
  procedures = [],
}: RoReleasedDocumentsPanelProps) {
  const { t } = useTranslation();
  const [documents, setDocuments] = useState<FieldFixDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await api.fieldFixes.listDocuments(fieldFixId, {
        rc_region_id: roRegionId,
        portal_role: portalRole,
      });
      setDocuments((Array.isArray(rows) ? rows : []).filter(isActiveDoc));
    } catch {
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  }, [fieldFixId, roRegionId, portalRole]);

  useEffect(() => {
    load();
  }, [load, regionId]);

  const qmDocs = useMemo(
    () => documents.filter((d) => isQmDoc(d, regionId)),
    [documents, regionId],
  );
  const csDocs = useMemo(
    () => documents.filter((d) => isCsDoc(d, regionId)),
    [documents, regionId],
  );

  const findCore = (list: FieldFixDocument[], type: CoreDocType) =>
    list.find((d) => d.document_type === type);

  const qmAdditional = qmDocs.filter((d) => d.document_type === 'qm_additional');
  const csAdditional = csDocs.filter((d) => d.document_type === 'region_additional');

  const qmCoreByType = useMemo(
    () =>
      CORE_TYPES.map((type) => ({ type, doc: findCore(qmDocs, type) })).filter(
        (row): row is { type: CoreDocType; doc: FieldFixDocument } => Boolean(row.doc),
      ),
    [qmDocs],
  );

  const csCoreByType = useMemo(
    () =>
      (['cover_letter', 'work_order'] as CoreDocType[])
        .map((type) => ({ type, doc: findCore(csDocs, type) }))
        .filter((row): row is { type: CoreDocType; doc: FieldFixDocument } => Boolean(row.doc)),
    [csDocs],
  );

  const hasQmSection = qmCoreByType.length > 0 || qmAdditional.length > 0;
  const hasCsSection = csCoreByType.length > 0 || csAdditional.length > 0;

  const handleDownload = async (doc: FieldFixDocument) => {
    setDownloadingId(doc.id);
    try {
      await api.fieldFixes.downloadAdditionalDocumentToFile(
        fieldFixId,
        doc.id,
        doc.file_name,
        { rc_region_id: roRegionId, portal_role: portalRole },
      );
    } catch (err) {
      console.error('Document download failed', err);
    } finally {
      setDownloadingId(null);
    }
  };

  const openPreview = (doc: FieldFixDocument, flow: 'QM' | 'CS') => {
    if (!CORE_TYPES.includes(doc.document_type as CoreDocType)) {
      void handleDownload(doc);
      return;
    }
    setPreview({ doc, flow });
  };

  const previewType = preview?.doc.document_type as CoreDocType | undefined;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {t('documents.loading', 'Loading documents…')}
      </div>
    );
  }

  return (
    <>
      <div className="space-y-6 p-4">
        {!hasQmSection && !hasCsSection ? (
          <p className="text-sm text-slate-500 py-4 text-center">
            {t('fieldFix.roNoSharedDocs', 'No documents were shared with your region for this release.')}
          </p>
        ) : null}

        {hasQmSection ? (
          <section>
            <h3 className="text-sm font-semibold text-slate-900 mb-1">
              {t('fieldFix.roQmDocumentsSection', 'QM documents')}
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              {t(
                'fieldFix.roQmDocumentsSectionDesc',
                'Documents from Quality Management that CS-HQ shared with your region.',
              )}
            </p>
            <div className="space-y-2">
              {qmCoreByType.map(({ type, doc }) => (
                <DocumentRow
                  key={`qm-${type}`}
                  label={t(TYPE_LABEL_KEY[type], TYPE_FALLBACK[type])}
                  doc={doc}
                  downloading={downloadingId === doc.id}
                  onDownload={() => void handleDownload(doc)}
                  onPreview={() => openPreview(doc, 'QM')}
                />
              ))}
              <AdditionalRows
                docs={qmAdditional}
                downloadingId={downloadingId}
                onDownload={handleDownload}
                onPreview={(doc) => openPreview(doc, 'QM')}
              />
            </div>
          </section>
        ) : null}

        {hasCsSection ? (
          <section className={cn(hasQmSection && 'border-t border-slate-100 pt-6')}>
            <h3 className="text-sm font-semibold text-slate-900 mb-1">
              {t('fieldFix.roCsDocumentsSection', 'CS documents')}
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              {t(
                'fieldFix.roCsDocumentsSectionDesc',
                'Region-specific documents from CS-HQ shared with your region.',
              )}
            </p>
            <div className="space-y-2">
              {csCoreByType.map(({ type, doc }) => (
                <DocumentRow
                  key={`cs-${type}`}
                  label={t(TYPE_LABEL_KEY[type], TYPE_FALLBACK[type])}
                  doc={doc}
                  downloading={downloadingId === doc.id}
                  onDownload={() => void handleDownload(doc)}
                  onPreview={() => openPreview(doc, 'CS')}
                />
              ))}
              <AdditionalRows
                docs={csAdditional}
                downloadingId={downloadingId}
                onDownload={handleDownload}
                onPreview={(doc) => openPreview(doc, 'CS')}
              />
            </div>
          </section>
        ) : null}
      </div>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className={DOCUMENT_PREVIEW_DIALOG_CONTENT_CLASS}>
          {preview && previewType ? (
            <DocumentPreview
              type={previewType}
              documentFlow={preview.flow}
              fieldFixId={fieldFixId}
              regionId={preview.flow === 'CS' ? regionId : null}
              roRegionId={roRegionId}
              portalRole={portalRole}
              preferGeneratedPreview
              persistedDocumentId={preview.doc.id}
              procedures={procedures}
              data={previewData}
              onClose={() => setPreview(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
