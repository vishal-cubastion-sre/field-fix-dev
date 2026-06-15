import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { useSnackbar } from '../../modules/user-management/context/SnackbarContext';
import DropdownSelect from '../../components/common/DropdownSelect';
import { filterOperationalRegions } from '../../app/utils/csRegionSegregation';
import './MasterModel.css';

const EMPTY_DRAFT = {
  region_id: '',
  email: '',
  is_primary: true,
  display_order: 0,
};

const EmailConfigurations = () => {
  const { t } = useTranslation();
  const { success, error: showError } = useSnackbar();
  const [rows, setRows] = useState([]);
  const [regions, setRegions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterRegion, setFilterRegion] = useState('all');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [list, regs] = await Promise.all([
        api.notificationRecipients.list({ category: 'cs_cover_letter', active: true }),
        api.master.getRegions(),
      ]);
      setRows(list);
      setRegions(regs || []);
    } catch (e) {
      showError(e.message || t('pages.masterModel.emailConfigurations.loadError'));
    } finally {
      setLoading(false);
    }
  }, [showError, t]);

  useEffect(() => {
    reload();
  }, [reload]);

  const operationalRegions = useMemo(() => filterOperationalRegions(regions), [regions]);

  const regionOptions = useMemo(
    () =>
      operationalRegions.map((r) => ({
        value: r.id,
        label: `${r.code} — ${r.name}`,
      })),
    [operationalRegions],
  );

  useEffect(() => {
    if (filterRegion !== 'all' && !operationalRegions.some((r) => r.id === filterRegion)) {
      setFilterRegion('all');
    }
  }, [filterRegion, operationalRegions]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (filterRegion !== 'all' && (r.region_id || '') !== filterRegion) return false;
      return true;
    });
  }, [rows, filterRegion]);

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.email || !/^.+@.+\..+$/.test(draft.email)) {
      showError(t('pages.masterModel.emailConfigurations.emailRequired'));
      return;
    }
    if (!draft.region_id) {
      showError(t('pages.masterModel.emailConfigurations.regionRequired'));
      return;
    }
    setSaving(true);
    try {
      await api.notificationRecipients.create({
        region_id: draft.region_id,
        country_id: null,
        role_code: null,
        recipient_type: 'to',
        category: 'cs_cover_letter',
        email: draft.email.trim(),
        name: null,
        display_order: Number(draft.display_order) || 0,
        is_primary: Boolean(draft.is_primary),
        active: true,
      });
      setDraft(null);
      success(t('pages.masterModel.emailConfigurations.saved'));
      await reload();
    } catch (e) {
      showError(e.message || t('pages.masterModel.emailConfigurations.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row) => {
    if (!window.confirm(t('pages.masterModel.emailConfigurations.confirmDelete'))) return;
    try {
      await api.notificationRecipients.remove(row.id);
      success(t('pages.masterModel.emailConfigurations.deleted'));
      await reload();
    } catch (e) {
      showError(e.message || t('pages.masterModel.emailConfigurations.deleteError'));
    }
  };

  return (
    <div className="master-model-tab-content">
      <div className="page-content">
        <div className="card bg-white rounded-[10px] p-4 md:p-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-[#344054]">
                {t('pages.masterModel.emailConfigurations.title')}
              </h2>
              <p className="mt-1 text-sm text-[#667085] max-w-2xl">
                {t('pages.masterModel.emailConfigurations.description')}
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="border-common h-10 px-4 py-2 flex items-center gap-2 text-sm" onClick={reload}>
                <RefreshCw className="h-4 w-4" />
                {t('common.refresh', 'Refresh')}
              </button>
              <button
                type="button"
                className="border-common h-10 px-4 py-2 flex items-center gap-2 text-sm bg-[#D80C0C] text-white border-[#D80C0C]"
                onClick={() => setDraft({ ...EMPTY_DRAFT })}
              >
                <Plus className="h-4 w-4" />
                {t('pages.masterModel.emailConfigurations.add')}
              </button>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-3">
            <label className="text-sm font-medium text-[#475467]" htmlFor="region-filter">
              {t('common.region', 'Region')}
            </label>
            <div className="min-w-[260px] max-w-full">
              <DropdownSelect
                id="region-filter"
                value={filterRegion}
                onValueChange={setFilterRegion}
                placeholder={t('common.all', 'All')}
                triggerClassName="h-10 border-[#D0D5DD] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20"
                options={[
                  { value: 'all', label: t('common.all', 'All') },
                  ...regionOptions,
                ]}
              />
            </div>
          </div>

          {draft ? (
            <div className="mb-5 rounded-lg border border-[#EAECF0] bg-[#FCFCFD] p-4">
              <h3 className="text-sm font-semibold text-[#344054] mb-3">
                {t('pages.masterModel.emailConfigurations.newTitle')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#667085] mb-1">{t('common.region', 'Region')}</label>
                  <DropdownSelect
                    value={draft.region_id || ''}
                    onValueChange={(value) => setDraft({ ...draft, region_id: value })}
                    placeholder={t('pages.masterModel.emailConfigurations.selectRegion')}
                    triggerClassName="h-10 border-[#D0D5DD] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20"
                    options={regionOptions}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#667085] mb-1">{t('common.email', 'Email')}</label>
                  <input
                    type="email"
                    className="h-10 w-full rounded-lg border border-[#EAECF0] bg-white px-3 text-sm"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#667085] mb-1">{t('pages.masterModel.emailConfigurations.displayOrder')}</label>
                  <input
                    type="number"
                    className="h-10 w-full rounded-lg border border-[#EAECF0] bg-white px-3 text-sm"
                    value={String(draft.display_order ?? 0)}
                    onChange={(e) => setDraft({ ...draft, display_order: Number(e.target.value) })}
                  />
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2 text-sm text-[#344054] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(draft.is_primary)}
                      onChange={(e) => setDraft({ ...draft, is_primary: e.target.checked })}
                    />
                    {t('pages.masterModel.emailConfigurations.primaryTo')}
                  </label>
                </div>
              </div>
              <p className="mt-2 text-xs text-[#667085]">
                {draft.is_primary
                  ? t('pages.masterModel.emailConfigurations.primaryHint')
                  : t('pages.masterModel.emailConfigurations.nonPrimaryHint')}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" className="border-common h-9 px-3 text-sm flex items-center gap-1" onClick={() => setDraft(null)}>
                  <X className="h-4 w-4" />
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="button"
                  className="border-common h-9 px-3 text-sm flex items-center gap-1 bg-[#D80C0C] text-white border-[#D80C0C]"
                  onClick={handleSave}
                  disabled={saving}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {t('common.save', 'Save')}
                </button>
              </div>
            </div>
          ) : null}

          <div className="master-table-container min-w-0 overflow-x-auto rounded-lg border border-gray-200">
            {loading ? (
              <div className="flex items-center gap-2 p-6 text-sm text-[#667085]">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('common.loading', 'Loading…')}
              </div>
            ) : filtered.length === 0 ? (
              <p className="p-6 text-sm text-[#667085]">{t('pages.masterModel.emailConfigurations.empty')}</p>
            ) : (
              <table className="min-w-full divide-y divide-gray-200 text-sm">
                <thead className="bg-[#F9FAFB]">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold text-[#475467]">{t('common.region', 'Region')}</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#475467]">{t('common.email', 'Email')}</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#475467]">{t('pages.masterModel.emailConfigurations.section')}</th>
                    <th className="px-4 py-3 text-left font-semibold text-[#475467]">{t('pages.masterModel.emailConfigurations.displayOrder')}</th>
                    <th className="px-4 py-3 text-right font-semibold text-[#475467]">{t('templates.cols.actions', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-[#344054]">
                        {row.region_code} — {row.region_name}
                      </td>
                      <td className="px-4 py-3 text-[#344054]">{row.email}</td>
                      <td className="px-4 py-3 text-[#344054]">
                        {row.is_primary !== false
                          ? t('pages.masterModel.emailConfigurations.sectionTo')
                          : t('pages.masterModel.emailConfigurations.sectionFrom')}
                      </td>
                      <td className="px-4 py-3 text-[#667085]">{row.display_order}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-red-50"
                          onClick={() => handleDelete(row)}
                          aria-label={t('common.delete', 'Delete')}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmailConfigurations;
