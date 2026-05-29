import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parse } from 'date-fns';
import { Calendar as CalendarIcon, Send, X } from 'lucide-react';
import i18n from '../../../i18n';
import { api, fieldFixScopeForPortal, type FieldFixScopeQuery } from '../../../lib/api';
import { Button } from '../../../app/components/ui/button';
import { Calendar } from '../../../app/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '../../../app/components/ui/popover';
import { cn } from '../../../app/components/ui/utils';
import DropdownSelect, {
  MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
} from '../../../components/common/DropdownSelect';
import VinUploadSection from './VinUploadSection';
import DocumentUploadSection from './DocumentUploadSection';
import ReleaseToROModal from './ReleaseToROModal';
import ReleaseToGDModal from './ReleaseToGDModal';
import type { UserRole } from '../../../app/App';
import NotificationMultilocaleContent, {
  emptyLocales,
  OPTIONAL_LOCALES,
  type ContentLocaleCode,
} from './NotificationMultilocaleContent';

const NOTIFICATION_TYPES = [
  'Reminder',
  'Warranty Extension',
  'Recall Campaign',
  'Service Advisory',
  'Broadcast',
];

const FIELD_FIX_NOTIFICATION_TYPES = ['Pre-Notification', 'Reminder', 'Important', 'Others'];

const CFT_TEAMS = ['Chassis', 'Powertrain', 'Body', 'Electrical', 'Other'];

const PRIORITIES = ['low', 'medium', 'high'] as const;

const ALL_CONTENT_LOCALES: ContentLocaleCode[] = ['en', 'de', 'es', 'it', 'fr'];

function ymdToDate(ymd: string): Date | undefined {
  if (!ymd?.trim()) return undefined;
  const d = parse(ymd.trim(), 'yyyy-MM-dd', new Date());
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function dateToYmd(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

function htmlToPlainText(html: string): string {
  if (!html) return '';
  const d = document.createElement('div');
  d.innerHTML = html;
  return (d.textContent || d.innerText || '').trim();
}

function buildContentLocalesPayload(loc: Record<ContentLocaleCode, string>): Record<string, string> {
  const o: Record<string, string> = {};
  for (const k of ALL_CONTENT_LOCALES) {
    if (htmlToPlainText(loc[k]).trim()) o[k] = loc[k];
  }
  return o;
}

function localeDisplayName(code: ContentLocaleCode): string {
  const keys: Record<ContentLocaleCode, string> = {
    en: 'lang.en',
    de: 'lang.de',
    es: 'lang.es',
    it: 'lang.it',
    fr: 'lang.fr',
  };
  return i18n.t(keys[code]);
}

/** Fills empty selected locales from English via API; does not overwrite tabs the user already filled. */
async function mergeContentLocalesWithAutoTranslate(
  loc: Record<ContentLocaleCode, string>,
  optionalSelected: Set<ContentLocaleCode>,
  fieldFixId?: string | null,
  fieldFixScope?: FieldFixScopeQuery
): Promise<Record<ContentLocaleCode, string>> {
  const merged: Record<ContentLocaleCode, string> = { ...loc };
  const targets = [...optionalSelected].filter((code) => !htmlToPlainText(merged[code]).trim());
  if (targets.length === 0) return merged;

  if (!htmlToPlainText(merged.en).trim()) {
    throw new Error(i18n.t('notifications.create.errors.englishWhenOptional'));
  }

  try {
    const { translations } =
      fieldFixId != null && String(fieldFixId).trim() !== ''
        ? await api.fieldFixes.translateCampaignNotificationContent(
            fieldFixId,
            {
              html: merged.en,
              from: 'en',
              targets,
            },
            fieldFixScope
          )
        : await api.campaignNotifications.translateContent({
            html: merged.en,
            from: 'en',
            targets,
          });
    for (const code of targets) {
      if (translations[code]) merged[code] = translations[code];
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    const lower = msg.toLowerCase();
    if (
      lower.includes('not configured') ||
      lower.includes('503') ||
      lower.includes('service unavailable')
    ) {
      throw new Error(i18n.t('notifications.create.errors.translationUnavailable'));
    }
    throw e instanceof Error ? e : new Error(msg);
  }

  const stillMissing = [...optionalSelected].filter((code) => !htmlToPlainText(merged[code]).trim());
  if (stillMissing.length > 0) {
    const labels = stillMissing.map((c) => localeDisplayName(c)).join(', ');
    throw new Error(
      `Could not obtain translation for: ${labels}. Try again, use “Translate to selected languages” to preview, or enter those languages manually.`
    );
  }

  return merged;
}

export interface NotificationCreateModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** When set, POST /api/field-fixes/:id/campaign-notifications and Field Fix–scoped translate. */
  fieldFixId?: string | null;
  /** Render form without full-screen overlay (Field Fix Notifications screen). */
  embedInline?: boolean;
  /** One-time prefill when opening (e.g. from Field Fix). */
  initialForm?: {
    title?: string;
    cft_number?: string;
    cft_team?: string;
    failure_description?: string;
    contentLocalesEn?: string;
  };
  /** Active portal role when creating from a field fix (CS → RO, RC → GD). */
  userRole?: UserRole;
  roRegionId?: string | null;
  gdCountry?: string | null;
}

const NotificationCreateModal: React.FC<NotificationCreateModalProps> = ({
  open,
  onClose,
  onSuccess,
  fieldFixId = null,
  embedInline = false,
  initialForm,
  userRole = 'creator',
  roRegionId = null,
  gdCountry = null,
}) => {
  const { t } = useTranslation();
  const fieldFixScope = fieldFixScopeForPortal(userRole, roRegionId, gdCountry);
  const [editorResetKey, setEditorResetKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<'idle' | 'translating' | 'saving' | 'sending'>('idle');
  const [postCreateRelease, setPostCreateRelease] = useState<{
    id: number;
    target: 'ro' | 'gd';
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    notification_type: '',
    cft_number: '',
    cft_team: '',
    title: '',
    failure_description: '',
    priority: 'medium' as (typeof PRIORITIES)[number],
    release_date: '',
    expiry_date: '',
  });

  const [contentLocales, setContentLocales] = useState<Record<ContentLocaleCode, string>>(emptyLocales);
  const [optionalSelected, setOptionalSelected] = useState<Set<ContentLocaleCode>>(() => new Set());

  const [vinFile, setVinFile] = useState<File | null>(null);
  const [vinCount, setVinCount] = useState(0);
  const [documents, setDocuments] = useState<File[]>([]);
  const [releaseDatePopoverOpen, setReleaseDatePopoverOpen] = useState(false);
  const [expiryDatePopoverOpen, setExpiryDatePopoverOpen] = useState(false);

  const resetAll = useCallback(() => {
    setError(null);
    setReleaseDatePopoverOpen(false);
    setExpiryDatePopoverOpen(false);
    setForm({
      notification_type: '',
      cft_number: '',
      cft_team: '',
      title: '',
      failure_description: '',
      priority: 'medium',
      release_date: '',
      expiry_date: '',
    });
    setContentLocales(emptyLocales());
    setOptionalSelected(new Set());
    setVinFile(null);
    setVinCount(0);
    setDocuments([]);
    setPostCreateRelease(null);
    setEditorResetKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (!open) return;
    resetAll();
    if (initialForm && fieldFixId != null && String(fieldFixId).trim() !== '') {
      setForm((prev) => ({
        ...prev,
        title: initialForm.title ?? prev.title,
        cft_number: initialForm.cft_number ?? prev.cft_number,
        cft_team: initialForm.cft_team ?? prev.cft_team,
        failure_description: initialForm.failure_description ?? prev.failure_description,
      }));
      if (initialForm.contentLocalesEn?.trim()) {
        setContentLocales((prev) => ({ ...prev, en: initialForm.contentLocalesEn || prev.en }));
      }
    }
  }, [open, resetAll, initialForm, fieldFixId, embedInline]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const isBroadcast = form.notification_type === 'Broadcast';
  const isFieldFixContext = fieldFixId != null && String(fieldFixId).trim() !== '';

  const fieldFixSendTarget: 'ro' | 'gd' =
    userRole === 'ro' ? 'gd' : userRole === 'cshq' || userRole === 'cs_approver' ? 'ro' : 'ro';

  const finishFieldFixReleaseFlow = useCallback(() => {
    setPostCreateRelease(null);
    onSuccess();
    onClose();
  }, [onSuccess, onClose]);

  const validateForm = (): string | null => {
    if (!form.title?.trim()) return t('notifications.create.validation.titleRequired');
    if (!form.notification_type) return t('notifications.create.validation.typeRequired');
    if (!form.cft_number?.trim()) return t('notifications.create.validation.cftRequired');
    if (!form.cft_team) return t('notifications.create.validation.teamRequired');
    if (!form.failure_description?.trim()) return t('notifications.create.validation.failureRequired');
    const payload = buildContentLocalesPayload(contentLocales);
    if (Object.keys(payload).length > 0 && !htmlToPlainText(contentLocales.en).trim()) {
      return t('notifications.create.validation.englishRichRequired');
    }
    if (optionalSelected.size > 0 && !htmlToPlainText(contentLocales.en).trim()) {
      return t('notifications.create.validation.englishWhenLanguages');
    }
    return null;
  };

  const submitCreateWithMerged = async (merged: Record<ContentLocaleCode, string>): Promise<number> => {
    const formData = new FormData();
    formData.append('notification_type', form.notification_type);
    formData.append('cft_number', form.cft_number);
    formData.append('cft_team', form.cft_team);
    formData.append('title', form.title);
    formData.append('failure_description', form.failure_description);
    formData.append('content_locales', JSON.stringify(buildContentLocalesPayload(merged)));
    formData.append('priority', form.priority);
    formData.append('release_date', form.release_date || '');
    formData.append('expiry_date', form.expiry_date || '');

    if (vinFile) {
      formData.append('vin_list', vinFile);
    }
    documents.forEach((file) => {
      formData.append('documents', file);
    });

    let createdId: number;
    if (fieldFixId != null && String(fieldFixId).trim() !== '') {
      const created = await api.fieldFixes.createCampaignNotification(fieldFixId, formData, fieldFixScope);
      createdId = Number(created.notification_id);
    } else {
      const created = await api.campaignNotifications.create(formData);
      createdId = Number(created.notification_id);
    }
    if (!Number.isFinite(createdId)) {
      throw new Error('Invalid notification id returned from server');
    }
    return createdId;
  };

  const runSaveOrSend = async (releaseToCS: boolean) => {
    const v = validateForm();
    if (v) {
      setError(v);
      return;
    }
    setSaving(true);
    setError(null);
    const willTranslate = [...optionalSelected].some((code) => !htmlToPlainText(contentLocales[code]).trim());
    if (willTranslate) {
      setSubmitPhase('translating');
    } else {
      setSubmitPhase(releaseToCS ? 'sending' : 'saving');
    }
    try {
      const merged = await mergeContentLocalesWithAutoTranslate(
        contentLocales,
        optionalSelected,
        fieldFixId,
        fieldFixScope
      );
      if (willTranslate) {
        setSubmitPhase(releaseToCS ? 'sending' : 'saving');
      }
      const id = await submitCreateWithMerged(merged);
      if (releaseToCS) {
        if (isFieldFixContext) {
          setPostCreateRelease({ id, target: fieldFixSendTarget });
          return;
        }
        await api.campaignNotifications.releaseToCS(id);
      }
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : releaseToCS
            ? t('notifications.create.failedSend')
            : t('notifications.create.failedSave');
      setError(message);
    } finally {
      setSaving(false);
      setSubmitPhase('idle');
    }
  };

  const handleSaveDraft = async () => {
    await runSaveOrSend(false);
  };

  const handleSend = async () => {
    await runSaveOrSend(true);
  };

  if (!open) return null;

  const typeOptions =
    fieldFixId != null && String(fieldFixId).trim() !== '' ? FIELD_FIX_NOTIFICATION_TYPES : NOTIFICATION_TYPES;

  const panel = (
      <div
        className={`notification-modal-panel${embedInline ? ' notification-modal-panel--embed' : ''}`}
        role="dialog"
        aria-labelledby="notification-modal-title"
        aria-modal={embedInline ? undefined : 'true'}
        onClick={(e) => {
          if (!embedInline) e.stopPropagation();
        }}
      >
        {embedInline ? (
          <>
            <h2 id="notification-modal-title" className="sr-only">
              {t('notifications.create.newTitle')}
            </h2>
            <div className="notification-modal-header notification-modal-header--embed-toolbar">
              <button
                type="button"
                className="notification-modal-close"
                onClick={() => !saving && onClose()}
                aria-label={t('notifications.common.close')}
              >
                <X size={22} aria-hidden />
              </button>
            </div>
          </>
        ) : (
          <div className="notification-modal-header">
            <h2 id="notification-modal-title" className="notification-modal-title">
              {t('notifications.create.newTitle')}
            </h2>
            <button type="button" className="notification-modal-close" onClick={() => !saving && onClose()} aria-label={t('notifications.common.close')}>
              <X size={22} aria-hidden />
            </button>
          </div>
        )}

        <div className="notification-modal-progress">
          <p className="notification-modal-step-label">{t('notifications.create.stepLabel')}</p>
          <div className="notification-modal-progress-track">
            <div className="notification-modal-progress-fill" style={{ width: '100%' }} />
          </div>
        </div>

        {error && <div className="notification-modal-error">{error}</div>}

        <div className="notification-modal-section">
          <h3 className="notification-modal-section-title">{t('notifications.create.detailsSection')}</h3>
          <div className="notification-modal-details-grid">
            <div>
              <label className="notification-required-label">
                {t('notifications.create.titleLabel')} <span className="notification-asterisk">*</span>
              </label>
              <input name="title" value={form.title} onChange={handleChange} placeholder={t('notifications.create.titlePlaceholder')} />
            </div>
            <div>
              <label className="notification-required-label">
                {t('notifications.create.typeLabel')} <span className="notification-asterisk">*</span>
              </label>
              <DropdownSelect
                value={form.notification_type}
                onValueChange={(v: string) => setForm((prev) => ({ ...prev, notification_type: v }))}
                placeholder={t('notifications.create.selectType')}
                options={typeOptions.map((opt) => ({ value: opt, label: opt }))}
              />
            </div>
            <div>
              <label className="notification-required-label">
                {t('notifications.create.cftNumberLabel')} <span className="notification-asterisk">*</span>
              </label>
              <input name="cft_number" value={form.cft_number} onChange={handleChange} placeholder={t('notifications.create.cftNumberPlaceholder')} />
            </div>
            <div>
              <label className="notification-required-label">
                {t('notifications.create.cftTeamLabel')} <span className="notification-asterisk">*</span>
              </label>
              <DropdownSelect
                value={form.cft_team}
                onValueChange={(v: string) => setForm((prev) => ({ ...prev, cft_team: v }))}
                placeholder={t('notifications.create.selectTeam')}
                options={CFT_TEAMS.map((team) => ({ value: team, label: team }))}
              />
            </div>
          </div>
          <div className="notification-modal-field-full">
            <label className="notification-required-label">
              {t('notifications.create.failureDescLabel')} <span className="notification-asterisk">*</span>
            </label>
            <textarea
              name="failure_description"
              value={form.failure_description}
              onChange={handleChange}
              placeholder={t('notifications.create.failureDescPlaceholder')}
              rows={4}
            />
          </div>
          <div className="notification-modal-schedule-row">
            <div>
              <label>{t('notifications.create.priorityLabel')}</label>
              <DropdownSelect
                value={form.priority}
                onValueChange={(v: string) =>
                  setForm((prev) => ({ ...prev, priority: v as (typeof PRIORITIES)[number] }))
                }
                options={PRIORITIES.map((p) => ({
                  value: p,
                  label: t(`notifications.priorityLevel.${p}`),
                }))}
              />
            </div>
            <div>
              <label>{t('notifications.create.releaseDateLabel')}</label>
              <Popover open={releaseDatePopoverOpen} onOpenChange={setReleaseDatePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    className={cn(
                      MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
                      'min-h-[2.75rem] justify-start gap-2 font-medium text-[#344054]'
                    )}
                  >
                    <CalendarIcon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span
                      className={cn(
                        'truncate text-left text-[15px]',
                        form.release_date ? 'text-[#344054]' : 'text-[#667085]'
                      )}
                    >
                      {form.release_date
                        ? format(ymdToDate(form.release_date)!, 'dd/MM/yyyy')
                        : t('notifications.create.datePlaceholder', { defaultValue: 'dd/mm/yyyy' })}
                    </span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={8}
                  className="z-[2200] w-auto overflow-visible p-0 rounded-xl border border-slate-200 bg-white shadow-lg"
                >
                  <Calendar
                    mode="single"
                    defaultMonth={ymdToDate(form.release_date) ?? new Date()}
                    selected={ymdToDate(form.release_date)}
                    onSelect={(d) => {
                      if (!d) {
                        setForm((prev) => ({ ...prev, release_date: '' }));
                        return;
                      }
                      setForm((prev) => ({ ...prev, release_date: dateToYmd(d) }));
                      setReleaseDatePopoverOpen(false);
                    }}
                    initialFocus
                    className="p-3"
                  />
                  <div className="flex justify-center border-t border-slate-100 py-2">
                    <button
                      type="button"
                      className="text-sm font-medium text-[#D80C0C] hover:text-[#B0000C]"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, release_date: '' }));
                        setReleaseDatePopoverOpen(false);
                      }}
                    >
                      {t('notifications.common.clear')}
                    </button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <div>
              <label>{t('notifications.create.expiryDateLabel')}</label>
              <Popover open={expiryDatePopoverOpen} onOpenChange={setExpiryDatePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    className={cn(
                      MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
                      'min-h-[2.75rem] justify-start gap-2 font-medium text-[#344054]'
                    )}
                  >
                    <CalendarIcon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                    <span
                      className={cn(
                        'truncate text-left text-[15px]',
                        form.expiry_date ? 'text-[#344054]' : 'text-[#667085]'
                      )}
                    >
                      {form.expiry_date
                        ? format(ymdToDate(form.expiry_date)!, 'dd/MM/yyyy')
                        : t('notifications.create.datePlaceholder', { defaultValue: 'dd/mm/yyyy' })}
                    </span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  sideOffset={8}
                  className="z-[2200] w-auto overflow-visible p-0 rounded-xl border border-slate-200 bg-white shadow-lg"
                >
                  <Calendar
                    mode="single"
                    defaultMonth={ymdToDate(form.expiry_date) ?? new Date()}
                    selected={ymdToDate(form.expiry_date)}
                    onSelect={(d) => {
                      if (!d) {
                        setForm((prev) => ({ ...prev, expiry_date: '' }));
                        return;
                      }
                      setForm((prev) => ({ ...prev, expiry_date: dateToYmd(d) }));
                      setExpiryDatePopoverOpen(false);
                    }}
                    initialFocus
                    className="p-3"
                  />
                  <div className="flex justify-center border-t border-slate-100 py-2">
                    <button
                      type="button"
                      className="text-sm font-medium text-[#D80C0C] hover:text-[#B0000C]"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, expiry_date: '' }));
                        setExpiryDatePopoverOpen(false);
                      }}
                    >
                      {t('notifications.common.clear')}
                    </button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
          {!isBroadcast && (
            <div className="notification-modal-field-full">
              <VinUploadSection
                vinFile={vinFile}
                onFileChange={setVinFile}
                vinCount={vinCount}
                onVinCountChange={setVinCount}
              />
            </div>
          )}
          <div className="notification-modal-field-full">
            <DocumentUploadSection documents={documents} onDocumentsChange={setDocuments} variant="notification" />
          </div>
        </div>

        <div className="notification-modal-section">
          <h3 className="notification-modal-section-title">{t('notifications.create.contentSection')}</h3>
          <NotificationMultilocaleContent
            resetKey={editorResetKey}
            value={contentLocales}
            onChange={setContentLocales}
            optionalSelected={optionalSelected}
            onOptionalSelectedChange={setOptionalSelected}
          />
        </div>

        <div className="notification-modal-footer">
          <button type="button" className="notification-btn-muted" onClick={() => !saving && onClose()} disabled={saving}>
            {t('notifications.common.cancel')}
          </button>
          <button type="button" className="notification-btn-outline" onClick={handleSaveDraft} disabled={saving}>
            {saving
              ? submitPhase === 'translating'
                ? t('notifications.create.translating')
                : t('notifications.create.saveSaving')
              : t('notifications.create.saveNotification')}
          </button>
          <button type="button" className="notification-btn-solid" onClick={handleSend} disabled={saving}>
            <Send size={16} aria-hidden />
            {saving
              ? submitPhase === 'translating'
                ? t('notifications.create.translating')
                : isFieldFixContext
                  ? t('notifications.fieldFix.sendingFlow')
                  : t('notifications.create.sendingEllipsis')
              : isFieldFixContext
                ? fieldFixSendTarget === 'gd'
                  ? t('notifications.fieldFix.primarySendToGd')
                  : t('notifications.fieldFix.primarySend')
                : t('notifications.create.send')}
          </button>
        </div>
      </div>
  );

  const fieldFixRecipientStep = isFieldFixContext;

  const releaseFollowUpModal =
    postCreateRelease != null ? (
      postCreateRelease.target === 'gd' ? (
        <ReleaseToGDModal
          notificationId={postCreateRelease.id}
          fieldFixId={fieldFixId}
          fieldFixScope={fieldFixScope}
          roRegionId={roRegionId}
          requireRoRegionForGdModal={userRole === 'ro' && !fieldFixRecipientStep}
          startAtRecipientStep={fieldFixRecipientStep}
          onClose={finishFieldFixReleaseFlow}
          onComplete={finishFieldFixReleaseFlow}
        />
      ) : (
        <ReleaseToROModal
          notificationId={postCreateRelease.id}
          fieldFixId={fieldFixId}
          fieldFixScope={fieldFixScope}
          startAtRecipientStep={fieldFixRecipientStep}
          onClose={finishFieldFixReleaseFlow}
          onComplete={finishFieldFixReleaseFlow}
        />
      )
    ) : null;

  if (postCreateRelease != null) {
    return releaseFollowUpModal;
  }

  if (embedInline) {
    return <div className="notification-modal-embed-root">{panel}</div>;
  }

  return (
    <div className="notification-modal-overlay" role="presentation" onClick={() => !saving && onClose()}>
      {panel}
    </div>
  );
};

export default NotificationCreateModal;
