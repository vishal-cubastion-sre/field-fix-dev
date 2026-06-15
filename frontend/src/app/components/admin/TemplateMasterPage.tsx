import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  XCircle,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { Badge } from '../ui/badge';
import { api, type TemplateMasterRow, type Region } from '../../../lib/api';
import { useTranslation } from 'react-i18next';

const DOC_TYPES = ['cover_letter', 'work_order', 'vin_list'] as const;
const FLOWS = ['QM', 'CS'] as const;

type DocType = (typeof DOC_TYPES)[number];
type Flow = (typeof FLOWS)[number];

interface UploadFormState {
  template_key: string;
  flow: Flow;
  document_type: DocType;
  region_id: string;
  campaign_type: string;
  description: string;
}

const EMPTY_FORM: UploadFormState = {
  template_key: '',
  flow: 'QM',
  document_type: 'cover_letter',
  region_id: '',
  campaign_type: '',
  description: '',
};

export function TemplateMasterPage() {
  const { t } = useTranslation();
  const [templates, setTemplates] = useState<TemplateMasterRow[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadForm, setUploadForm] = useState<UploadFormState>(EMPTY_FORM);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [filterFlow, setFilterFlow] = useState<'all' | Flow>('all');
  const [filterType, setFilterType] = useState<'all' | DocType>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tpls, regs] = await Promise.all([
        api.templates.list(),
        api.master.getRegions(),
      ]);
      setTemplates(tpls);
      setRegions(regs || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const filtered = useMemo(() => {
    return templates.filter((t) => {
      if (filterFlow !== 'all' && t.flow !== filterFlow) return false;
      if (filterType !== 'all' && t.document_type !== filterType) return false;
      return true;
    });
  }, [templates, filterFlow, filterType]);

  const handleToggleActive = useCallback(
    async (row: TemplateMasterRow) => {
      try {
        await api.templates.update(row.id, { active: !row.active });
        await reload();
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [reload],
  );

  const handleDelete = useCallback(
    async (row: TemplateMasterRow) => {
      if (!confirm(t('templates.confirmDelete', 'Deactivate this template? Existing generated documents are preserved.'))) {
        return;
      }
      try {
        await api.templates.softDelete(row.id);
        await reload();
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [reload, t],
  );

  const handleUploadSubmit = useCallback(async () => {
    setError(null);
    setSuccess(null);
    if (!uploadFile) {
      setError(t('templates.errors.fileRequired', 'Choose a .docx or .xlsx file'));
      return;
    }
    if (!uploadForm.template_key.trim()) {
      setError(t('templates.errors.keyRequired', 'Template key is required'));
      return;
    }
    setUploadBusy(true);
    try {
      await api.templates.upload(uploadFile, {
        template_key: uploadForm.template_key.trim(),
        flow: uploadForm.flow,
        document_type: uploadForm.document_type,
        region_id: uploadForm.flow === 'CS' && uploadForm.region_id ? uploadForm.region_id : null,
        campaign_type: uploadForm.campaign_type.trim() || null,
        description: uploadForm.description.trim() || null,
      });
      setSuccess(t('templates.uploadSuccess', 'Template uploaded and activated'));
      setUploadForm(EMPTY_FORM);
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setUploadOpen(false);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploadBusy(false);
    }
  }, [uploadFile, uploadForm, reload, t]);

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {t('templates.title', 'Template Master')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'templates.description',
              'Manage the DOCX/XLSX templates used to generate field-fix cover letters, work orders, and VIN lists.',
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={reload}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            {t('common.refresh', 'Refresh')}
          </Button>
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="mr-1.5 h-4 w-4" />
            {t('templates.upload', 'Upload new')}
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 py-4">
          <div className="flex items-center gap-2">
            <Label className="text-xs text-slate-500">{t('templates.filters.flow', 'Flow')}</Label>
            <Select value={filterFlow} onValueChange={(v) => setFilterFlow(v as typeof filterFlow)}>
              <SelectTrigger className="h-8 w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all', 'All')}</SelectItem>
                <SelectItem value="QM">QM</SelectItem>
                <SelectItem value="CS">CS</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label className="text-xs text-slate-500">
              {t('templates.filters.type', 'Document type')}
            </Label>
            <Select value={filterType} onValueChange={(v) => setFilterType(v as typeof filterType)}>
              <SelectTrigger className="h-8 w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all', 'All')}</SelectItem>
                <SelectItem value="cover_letter">{t('documents.types.coverLetter', 'Cover letter')}</SelectItem>
                <SelectItem value="work_order">{t('documents.types.workOrder', 'Work order')}</SelectItem>
                <SelectItem value="vin_list">{t('documents.types.vinList', 'VIN list')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      ) : null}
      {success ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {success}
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('templates.listTitle', 'Templates')}</CardTitle>
          <CardDescription>{filtered.length} {t('templates.shown', 'shown')}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('common.loading', 'Loading…')}
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-slate-500">{t('templates.empty', 'No templates yet.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('templates.cols.key', 'Key')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('templates.cols.flow', 'Flow')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('templates.cols.type', 'Type')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('templates.cols.scope', 'Scope')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('templates.cols.version', 'Version')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('templates.cols.active', 'Active')}</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-700">{t('templates.cols.actions', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 font-mono text-xs text-slate-800">
                        <div className="flex items-center gap-1.5">
                          {row.engine === 'docx' ? (
                            <FileText className="h-4 w-4 text-blue-600" />
                          ) : (
                            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                          )}
                          {row.template_key}
                        </div>
                        {row.description ? (
                          <div className="text-[11px] text-slate-500">{row.description}</div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2"><Badge variant="outline">{row.flow}</Badge></td>
                      <td className="px-3 py-2 text-slate-600">{row.document_type}</td>
                      <td className="px-3 py-2 text-slate-600">
                        {row.region_name ? `${row.region_code} — ${row.region_name}` : t('templates.scope.global', 'Global')}
                        {row.campaign_type ? <span className="ml-1 text-[11px] text-slate-500">[{row.campaign_type}]</span> : null}
                      </td>
                      <td className="px-3 py-2">v{row.version}</td>
                      <td className="px-3 py-2">
                        {row.active ? (
                          <span className="inline-flex items-center text-emerald-700">
                            <CheckCircle2 className="mr-1 h-4 w-4" />
                            {t('common.active', 'Active')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-slate-500">
                            <XCircle className="mr-1 h-4 w-4" />
                            {t('common.inactive', 'Inactive')}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            asChild
                          >
                            <a href={api.templates.downloadUrl(row.id)} target="_blank" rel="noopener noreferrer">
                              <Download className="mr-1 h-3.5 w-3.5" />
                              {t('common.download', 'Download')}
                            </a>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleActive(row)}
                          >
                            {row.active ? t('templates.deactivate', 'Deactivate') : t('templates.activate', 'Activate')}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(row)}
                            title={t('common.delete', 'Delete')}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('templates.upload', 'Upload new template')}</DialogTitle>
            <DialogDescription>
              {t(
                'templates.uploadDescription',
                'Upload a .docx (cover letter) or .xlsx (work order / VIN list) with docxtemplater placeholders.',
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="tpl-key">{t('templates.cols.key', 'Template key')}</Label>
              <Input
                id="tpl-key"
                value={uploadForm.template_key}
                placeholder="e.g. qm_cover_letter_v2"
                onChange={(e) => setUploadForm({ ...uploadForm, template_key: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t('templates.cols.flow', 'Flow')}</Label>
                <Select value={uploadForm.flow} onValueChange={(v) => setUploadForm({ ...uploadForm, flow: v as Flow, region_id: v === 'QM' ? '' : uploadForm.region_id })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FLOWS.map((f) => (
                      <SelectItem key={f} value={f}>{f}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{t('templates.cols.type', 'Document type')}</Label>
                <Select value={uploadForm.document_type} onValueChange={(v) => setUploadForm({ ...uploadForm, document_type: v as DocType })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {DOC_TYPES.map((d) => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {uploadForm.flow === 'CS' ? (
              <div className="space-y-1.5">
                <Label>{t('templates.cols.region', 'Region')}</Label>
                <Select value={uploadForm.region_id} onValueChange={(v) => setUploadForm({ ...uploadForm, region_id: v })}>
                  <SelectTrigger><SelectValue placeholder={t('templates.regionPlaceholder', 'All regions (fallback)')} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">{t('templates.regionAll', 'All regions (fallback)')}</SelectItem>
                    {regions.map((r) => (
                      <SelectItem key={r.id} value={r.id}>{r.code} — {r.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="tpl-campaign">{t('templates.cols.campaignType', 'Campaign type (optional)')}</Label>
              <Input
                id="tpl-campaign"
                value={uploadForm.campaign_type}
                placeholder="e.g. recall"
                onChange={(e) => setUploadForm({ ...uploadForm, campaign_type: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tpl-desc">{t('common.description', 'Description')}</Label>
              <Input
                id="tpl-desc"
                value={uploadForm.description}
                onChange={(e) => setUploadForm({ ...uploadForm, description: e.target.value })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tpl-file">{t('templates.fileLabel', 'File (.docx or .xlsx)')}</Label>
              <input
                id="tpl-file"
                ref={fileInputRef}
                type="file"
                accept=".docx,.xlsx"
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-md file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-white hover:file:bg-slate-700"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={uploadBusy}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button onClick={handleUploadSubmit} disabled={uploadBusy}>
              {uploadBusy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t('templates.uploadSubmit', 'Upload & activate')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default TemplateMasterPage;
