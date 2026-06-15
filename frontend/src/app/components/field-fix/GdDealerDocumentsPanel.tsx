import { useEffect, useState } from 'react';
import { Download, Eye, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Dialog, DialogContent } from '../ui/dialog';
import { api, fetchBlobGet, type FieldFixDocument } from '../../../lib/api';
import { useTranslation } from 'react-i18next';
import { DocumentPreview } from './DocumentPreview';
import type { RoReleasedDocumentsPreviewData } from './RoReleasedDocumentsPanel';
import type { WorkProcedure } from './WorkProceduresTable';
import { getSafeBlobIframeSrc, toSafeBlobPreviewUrl } from '../../../utils/safePreviewUrl';
import { DOCUMENT_PREVIEW_DIALOG_CONTENT_CLASS } from './documentPreviewDialogClasses';

type CoreDocType = 'cover_letter' | 'work_order' | 'vin_list';
const CORE_TYPES: CoreDocType[] = ['cover_letter', 'work_order', 'vin_list'];

function inferDocumentFlow(doc: FieldFixDocument): 'QM' | 'CS' {
  if (doc.document_type === 'region_additional') return 'CS';
  if (doc.document_type === 'qm_additional') return 'QM';
  if (doc.region_id && !doc.wsc_bucket_id) return 'CS';
  return 'QM';
}

function isPdfDoc(doc: FieldFixDocument): boolean {
  const mime = (doc.mime_type || '').toLowerCase();
  const name = (doc.file_name || '').toLowerCase();
  return mime.includes('pdf') || name.endsWith('.pdf');
}

function iconForDoc(doc: FieldFixDocument) {
  const type = doc.document_type;
  if (type === 'cover_letter') return <FileText className="h-4 w-4 shrink-0 text-slate-500" />;
  return <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-500" />;
}

type GeneratedPreview = {
  kind: 'generated';
  doc: FieldFixDocument;
  flow: 'QM' | 'CS';
};

type BlobPreview = {
  kind: 'blob';
  doc: FieldFixDocument;
};

type PreviewState = GeneratedPreview | BlobPreview;

export interface GdDealerDocumentsPanelProps {
  fieldFixId: string;
  documents: FieldFixDocument[];
  loading?: boolean;
  previewData: RoReleasedDocumentsPreviewData;
  procedures?: WorkProcedure[];
}

export function GdDealerDocumentsPanel({
  fieldFixId,
  documents,
  loading = false,
  previewData,
  procedures = [],
}: GdDealerDocumentsPanelProps) {
  const { t } = useTranslation();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewLoading, setPdfPreviewLoading] = useState(false);
  const [pdfPreviewError, setPdfPreviewError] = useState<string | null>(null);

  const handleDownload = async (doc: FieldFixDocument) => {
    setDownloadingId(doc.id);
    try {
      await api.fieldFixes.downloadAdditionalDocumentToFile(fieldFixId, doc.id, doc.file_name, {
        portal_role: 'gd',
      });
    } catch (err) {
      console.error('Document download failed', err);
    } finally {
      setDownloadingId(null);
    }
  };

  const openPreview = (doc: FieldFixDocument) => {
    if (CORE_TYPES.includes(doc.document_type as CoreDocType)) {
      setPreview({ kind: 'generated', doc, flow: inferDocumentFlow(doc) });
      return;
    }
    if (isPdfDoc(doc)) {
      setPreview({ kind: 'blob', doc });
      return;
    }
    void handleDownload(doc);
  };

  useEffect(() => {
    if (preview?.kind !== 'blob') {
      setPdfPreviewUrl(null);
      setPdfPreviewError(null);
      setPdfPreviewLoading(false);
      return;
    }
    const doc = preview.doc;
    let objectUrl: string | null = null;
    let cancelled = false;
    setPdfPreviewLoading(true);
    setPdfPreviewError(null);
    setPdfPreviewUrl(null);

    void (async () => {
      try {
        const params = new URLSearchParams({ portal_role: 'gd' });
        const blob = await fetchBlobGet(
          `/api/field-fixes/${fieldFixId}/documents/by-id/${doc.id}/download?${params}`,
          { showGlobalLoader: false },
        );
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        const safe = toSafeBlobPreviewUrl(objectUrl);
        if (!safe) {
          URL.revokeObjectURL(objectUrl);
          objectUrl = null;
          throw new Error('Preview unavailable');
        }
        setPdfPreviewUrl(safe);
      } catch (e) {
        if (!cancelled) {
          setPdfPreviewError(e instanceof Error ? e.message : 'Preview unavailable');
        }
      } finally {
        if (!cancelled) setPdfPreviewLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [preview, fieldFixId]);

  const closePreview = () => {
    setPreview(null);
    setPdfPreviewUrl(null);
  };

  const generatedPreview =
    preview?.kind === 'generated' ? preview : null;
  const previewType = generatedPreview?.doc.document_type as CoreDocType | undefined;
  const pdfIframeSrc = getSafeBlobIframeSrc(pdfPreviewUrl);

  if (loading) {
    return (
      <div className="py-10 flex items-center justify-center text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        {t('fieldFix.roLoadingMarkets')}
      </div>
    );
  }

  return (
    <>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {documents.map((doc) => (
          <li
            key={doc.id}
            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {iconForDoc(doc)}
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 truncate">
                  {doc.file_name || t('fieldFix.documentFallbackName', 'Document')}
                </p>
                {doc.created_at ? (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {new Date(doc.created_at).toLocaleString()}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button
                variant="outline"
                size="sm"
                className="border-slate-200"
                onClick={() => openPreview(doc)}
              >
                <Eye className="h-4 w-4 mr-2" />
                {t('documents.preview', 'Preview')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="border-slate-200"
                disabled={downloadingId === doc.id}
                onClick={() => void handleDownload(doc)}
              >
                {downloadingId === doc.id ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Download className="h-4 w-4 mr-2" />
                )}
                {t('fieldFix.detailDownload', 'Download')}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <Dialog open={Boolean(preview)} onOpenChange={(open) => !open && closePreview()}>
        <DialogContent className={DOCUMENT_PREVIEW_DIALOG_CONTENT_CLASS}>
          {generatedPreview && previewType ? (
            <DocumentPreview
              type={previewType}
              documentFlow={generatedPreview.flow}
              fieldFixId={fieldFixId}
              regionId={
                generatedPreview.flow === 'CS' ? generatedPreview.doc.region_id ?? null : null
              }
              portalRole="gd"
              preferGeneratedPreview
              persistedDocumentId={generatedPreview.doc.id}
              procedures={procedures}
              data={previewData}
              onClose={closePreview}
            />
          ) : preview?.kind === 'blob' ? (
            <div className="flex flex-col h-full min-h-0 bg-slate-100">
              <div className="flex-shrink-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide truncate pr-4">
                  {preview.doc.file_name}
                </h2>
                <Button variant="ghost" size="sm" onClick={closePreview}>
                  {t('common.close', 'Close')}
                </Button>
              </div>
              <div className="flex-1 min-h-0 p-4">
                {pdfPreviewLoading ? (
                  <div className="flex h-full items-center justify-center text-sm text-slate-500">
                    <Loader2 className="h-5 w-5 animate-spin mr-2" />
                    {t('documents.loading', 'Loading…')}
                  </div>
                ) : pdfPreviewError ? (
                  <p className="text-sm text-red-600 text-center py-8">{pdfPreviewError}</p>
                ) : pdfIframeSrc ? (
                  <iframe
                    src={pdfIframeSrc}
                    title={preview.doc.file_name || 'PDF preview'}
                    className="w-full h-full min-h-[480px] rounded-lg border border-slate-200 bg-white"
                  />
                ) : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
