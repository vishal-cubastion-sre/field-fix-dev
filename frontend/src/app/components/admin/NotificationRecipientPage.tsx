import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Trash2, RefreshCw, Save, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import {
  api,
  type NotificationRecipientRow,
  type Region,
} from '../../../lib/api';
import { useTranslation } from 'react-i18next';

const CATEGORIES = [
  'cs_cover_letter',
  'rc_market_manager',
  'rc_managers',
  'cfd_signoff',
  'release_to_rc',
  'release_to_gd',
  'reminder',
] as const;

const RECIPIENT_TYPES = ['to', 'cc', 'bcc'] as const;

type DraftRow = Partial<NotificationRecipientRow> & { _draftKey?: string };

export function NotificationRecipientPage() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<NotificationRecipientRow[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterRegion, setFilterRegion] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [draft, setDraft] = useState<DraftRow | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, regs] = await Promise.all([
        api.notificationRecipients.list({ active: true }),
        api.master.getRegions(),
      ]);
      setRows(list);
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
    return rows.filter((r) => {
      if (filterRegion !== 'all' && (r.region_id || '') !== filterRegion) return false;
      if (filterCategory !== 'all' && r.category !== filterCategory) return false;
      return true;
    });
  }, [rows, filterRegion, filterCategory]);

  const startAdd = () => {
    setDraft({
      region_id: '',
      country_id: null,
      role_code: null,
      recipient_type: 'to',
      category: 'cs_cover_letter',
      email: '',
      name: '',
      display_order: 0,
      active: true,
    });
  };

  const handleSave = useCallback(async () => {
    if (!draft) return;
    if (!draft.email || !/^.+@.+\..+$/.test(draft.email)) {
      setError(t('recipients.errors.email', 'Valid email required'));
      return;
    }
    if (!draft.region_id) {
      setError(t('recipients.errors.region', 'Region is required'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.notificationRecipients.create({
        region_id: draft.region_id || null,
        country_id: draft.country_id || null,
        role_code: draft.role_code || null,
        recipient_type: draft.recipient_type || 'to',
        category: draft.category || 'cs_cover_letter',
        email: draft.email,
        name: draft.name || null,
        display_order: Number(draft.display_order) || 0,
        active: draft.active ?? true,
      });
      setDraft(null);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, [draft, reload, t]);

  const handleDelete = useCallback(
    async (row: NotificationRecipientRow) => {
      if (!confirm(t('recipients.confirmDelete', 'Deactivate this recipient?'))) return;
      try {
        await api.notificationRecipients.remove(row.id);
        await reload();
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [reload, t],
  );

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {t('recipients.title', 'Notification Recipient Master')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'recipients.description',
              'Manage CS cover-letter recipients and notification cascade addresses per region.',
            )}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={reload}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            {t('common.refresh', 'Refresh')}
          </Button>
          <Button onClick={startAdd}>
            <Plus className="mr-1.5 h-4 w-4" />
            {t('recipients.add', 'Add recipient')}
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 py-4">
          <div className="flex items-center gap-2">
            <Label className="text-xs text-slate-500">{t('common.region', 'Region')}</Label>
            <Select value={filterRegion} onValueChange={setFilterRegion}>
              <SelectTrigger className="h-8 w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all', 'All')}</SelectItem>
                {regions.map((r) => (
                  <SelectItem key={r.id} value={r.id}>{r.code} — {r.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label className="text-xs text-slate-500">{t('recipients.category', 'Category')}</Label>
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all', 'All')}</SelectItem>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>
      ) : null}

      {draft ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('recipients.newTitle', 'New recipient')}</CardTitle>
            <CardDescription>{t('recipients.newDesc', 'These addresses are used to populate generated CS cover letters and notification cascades.')}</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label>{t('common.region', 'Region')}</Label>
              <Select value={draft.region_id || ''} onValueChange={(v) => setDraft({ ...draft, region_id: v })}>
                <SelectTrigger><SelectValue placeholder={t('recipients.regionPlaceholder', 'Select region')} /></SelectTrigger>
                <SelectContent>
                  {regions.map((r) => (
                    <SelectItem key={r.id} value={r.id}>{r.code} — {r.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t('recipients.category', 'Category')}</Label>
              <Select value={draft.category || 'cs_cover_letter'} onValueChange={(v) => setDraft({ ...draft, category: v as NotificationRecipientRow['category'] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t('recipients.type', 'To/Cc/Bcc')}</Label>
              <Select value={draft.recipient_type || 'to'} onValueChange={(v) => setDraft({ ...draft, recipient_type: v as NotificationRecipientRow['recipient_type'] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {RECIPIENT_TYPES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t('common.name', 'Display name')}</Label>
              <Input value={draft.name || ''} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>{t('common.email', 'Email')}</Label>
              <Input value={draft.email || ''} type="email" onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>{t('recipients.role', 'Role code (optional)')}</Label>
              <Input value={draft.role_code || ''} onChange={(e) => setDraft({ ...draft, role_code: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>{t('recipients.order', 'Display order')}</Label>
              <Input type="number" value={String(draft.display_order ?? 0)} onChange={(e) => setDraft({ ...draft, display_order: Number(e.target.value) })} />
            </div>
          </CardContent>
          <CardContent className="flex justify-end gap-2 pt-0">
            <Button variant="outline" onClick={() => setDraft(null)}>
              <X className="mr-1.5 h-4 w-4" />
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
              {t('common.save', 'Save')}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('recipients.listTitle', 'Active recipients')}</CardTitle>
          <CardDescription>{filtered.length} {t('common.rows', 'rows')}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('common.loading', 'Loading…')}
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-sm text-slate-500">{t('recipients.empty', 'No recipients configured yet.')}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('common.region', 'Region')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('recipients.category', 'Category')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('common.email', 'Email')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('common.name', 'Name')}</th>
                    <th className="px-3 py-2 text-left font-semibold text-slate-700">{t('recipients.type', 'Type')}</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-700">{t('templates.cols.actions', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 text-slate-700">{row.region_code} — {row.region_name}</td>
                      <td className="px-3 py-2"><Badge variant="outline">{row.category}</Badge></td>
                      <td className="px-3 py-2 text-slate-700">{row.email}</td>
                      <td className="px-3 py-2 text-slate-600">{row.name || '—'}</td>
                      <td className="px-3 py-2 uppercase text-slate-600">{row.recipient_type}</td>
                      <td className="px-3 py-2 text-right">
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(row)}>
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default NotificationRecipientPage;
