import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import { X } from 'lucide-react';
import { api, CampaignNotificationDetail, type FieldFixScopeQuery } from '../../../lib/api';
import NotificationResultDialog from './NotificationResultDialog';
import '../styles/Notifications.css';

interface ReleaseToGDModalProps {
  notificationId: number;
  onClose: () => void;
  onComplete: () => void;
  /** When set, countries are limited to this RO header region (must be passed with requireRoRegionForGdModal). */
  roRegionId?: string | null;
  /** RO flows: require a header region before step 2 and pass it to the API. */
  requireRoRegionForGdModal?: boolean;
  /** When set, country list is limited to countries on this field fix's VINs. */
  fieldFixId?: string | null;
  /** RO/GD portal scope for field-fix API access checks. */
  fieldFixScope?: FieldFixScopeQuery;
  /** Field-fix flows: open directly on country selection (skip summary step). */
  startAtRecipientStep?: boolean;
}

const ReleaseToGDModal: React.FC<ReleaseToGDModalProps> = ({
  notificationId,
  onClose,
  onComplete,
  roRegionId = null,
  requireRoRegionForGdModal = false,
  fieldFixId = null,
  fieldFixScope,
  startAtRecipientStep = false,
}) => {
  const { t } = useTranslation();
  const formatDate = useCallback(
    (d: string | null | undefined): string => {
      const dash = t('notifications.common.emDash');
      if (!d) return dash;
      try {
        const date = d.includes('T') ? parseISO(d) : new Date(d);
        if (Number.isNaN(date.getTime())) return dash;
        return format(date, 'dd/MM/yyyy');
      } catch {
        return dash;
      }
    },
    [t]
  );
  const [step, setStep] = useState<1 | 2>(startAtRecipientStep ? 2 : 1);
  const [detail, setDetail] = useState<CampaignNotificationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [countries, setCountries] = useState<
    { id: number; country_name: string; country_code?: string; already_released?: boolean }[]
  >([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [resultMessage, setResultMessage] = useState('');
  const completeAfterResultRef = useRef(false);
  const [countryQuery, setCountryQuery] = useState('');
  const [externalEmailsInput, setExternalEmailsInput] = useState('');

  const hasFieldFixScope = fieldFixId != null && String(fieldFixId).trim() !== '';
  const regionBlocked =
    requireRoRegionForGdModal &&
    !hasFieldFixScope &&
    (roRegionId == null || String(roRegionId).trim() === '');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const data = await api.campaignNotifications.getById(notificationId);
        if (!cancelled) setDetail(data);
      } catch {
        if (!cancelled) setDetailError(t('notifications.modalGd.loadFailed'));
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [notificationId]);

  useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    const loadCountries = async () => {
      setCountriesLoading(true);
      setError(null);
      if (regionBlocked) {
        if (!cancelled) {
          setCountries([]);
          setCountriesLoading(false);
        }
        return;
      }
      try {
        const opts =
          roRegionId != null && String(roRegionId).trim() !== ''
            ? { region: String(roRegionId).trim() }
            : undefined;
        const data = hasFieldFixScope
          ? await api.fieldFixes.getFieldFixCampaignNotificationCountries(
              fieldFixId!,
              notificationId,
              { ...opts, scope: fieldFixScope },
            )
          : await api.campaignNotifications.getAvailableCountries(notificationId, opts);
        if (!cancelled) {
          setCountries(data);
          setSelected([]);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '';
          setError(msg || t('notifications.modalGd.loadCountriesFailed'));
        }
      } finally {
        if (!cancelled) setCountriesLoading(false);
      }
    };
    loadCountries();
    return () => {
      cancelled = true;
    };
  }, [step, notificationId, roRegionId, requireRoRegionForGdModal, regionBlocked, fieldFixId, fieldFixScope, t]);

  useEffect(() => {
    if (step === 1) setCountryQuery('');
  }, [step]);

  const q = countryQuery.trim().toLowerCase();
  const filteredCountries =
    q === ''
      ? countries
      : countries.filter((c) => {
          const name = (c.country_name || '').toLowerCase();
          const code = (c.country_code || '').toLowerCase();
          return name.includes(q) || code.includes(q);
        });

  const selectableFilteredCountries = useMemo(
    () => filteredCountries.filter((c) => !c.already_released),
    [filteredCountries]
  );
  const filteredCountryNames = useMemo(
    () => selectableFilteredCountries.map((c) => c.country_name),
    [selectableFilteredCountries]
  );
  const allFilteredSelected =
    filteredCountryNames.length > 0 &&
    filteredCountryNames.every((n) => selected.includes(n));

  const toggleSelectAllFiltered = useCallback(() => {
    setSelected((prev) => {
      if (filteredCountryNames.length === 0) return prev;
      if (filteredCountryNames.every((n) => prev.includes(n))) {
        const drop = new Set(filteredCountryNames);
        return prev.filter((s) => !drop.has(s));
      }
      return [...new Set([...prev, ...filteredCountryNames])];
    });
  }, [filteredCountryNames]);

  const toggle = (name: string, alreadyReleased?: boolean) => {
    if (alreadyReleased) return;
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]
    );
  };

  const parseExternalEmails = (raw: string): string[] => {
    const parts = raw
      .split(/[\s,;]+/g)
      .map((s) => s.trim())
      .filter((s) => s.includes('@'));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of parts) {
      const k = p.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
    return out.slice(0, 50);
  };

  const handleRelease = async () => {
    const externalEmails = parseExternalEmails(externalEmailsInput);
    if (selected.length === 0 && externalEmails.length === 0) {
      setError(t('notifications.modalGd.selectCountryOrEmail', { defaultValue: 'Select at least one country or enter an external email.' }));
      return;
    }
    setReleasing(true);
    setError(null);
    try {
      const result = await api.campaignNotifications.releaseToGD(notificationId, selected, {
        ...(externalEmails.length > 0 ? { external_emails: externalEmails } : {}),
        ...(requireRoRegionForGdModal && roRegionId != null && String(roRegionId).trim() !== ''
          ? { region: String(roRegionId).trim() }
          : {}),
      });
      const ext = result.externalEmailCount ?? 0;
      setResultMessage(
        ext > 0
          ? `${t('notifications.detail.alertReleasedGd', { count: result.targetCount })} (${ext} external)`
          : t('notifications.detail.alertReleasedGd', { count: result.targetCount })
      );
      completeAfterResultRef.current = true;
      setResultOpen(true);
    } catch (err: any) {
      setError(err.message || t('notifications.detail.releaseFailed'));
    } finally {
      setReleasing(false);
    }
  };

  const handleResultDismiss = () => {
    setResultOpen(false);
    if (completeAfterResultRef.current) {
      completeAfterResultRef.current = false;
      onComplete();
    }
  };

  return (
    <>
    <div
      className="notification-modal-overlay notification-release-follow-up-overlay"
      role="presentation"
      onClick={() => !releasing && onClose()}
    >
      <div
        className="notification-modal-panel notification-release-wizard-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-gd-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="notification-modal-header">
          <h2 id="release-gd-title" className="notification-modal-title">
            {t('notifications.modalGd.title')}
          </h2>
          <button type="button" className="notification-modal-close" onClick={() => !releasing && onClose()} aria-label={t('notifications.common.close')}>
            <X size={22} />
          </button>
        </div>

        <div className="notification-modal-progress">
          <p className="notification-modal-step-label">
            {step === 1 ? t('notifications.modalGd.step1Label') : t('notifications.modalGd.step2Label')}
          </p>
          <div className="notification-modal-progress-track">
            <div className="notification-modal-progress-fill" style={{ width: step === 1 ? '50%' : '100%' }} />
          </div>
        </div>

        {step === 1 && (
          <>
            {detailError && <div className="notification-modal-error">{detailError}</div>}
            {detailLoading && <p className="notification-recipient-loading">{t('notifications.modalGd.loadingNotification')}</p>}
            {!detailLoading && detail && (
              <div className="notification-modal-section notification-release-summary">
                <h3 className="notification-modal-section-title">{t('notifications.modalGd.summaryTitle')}</h3>
                <div className="detail-grid">
                  <div className="detail-item">
                    <label>{t('notifications.modalShared.notificationNoLabel')}</label>
                    <span>{detail.notification_id}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.table.title')}</label>
                    <span>{detail.title}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.table.notificationType')}</label>
                    <span>{detail.notification_type}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.table.cftNo')}</label>
                    <span>{detail.cft_number || t('notifications.common.emDash')}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.table.cftTeam')}</label>
                    <span>{detail.cft_team || t('notifications.common.emDash')}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.filter.status')}</label>
                    <span>{t(`notifications.status.${detail.status}`, { defaultValue: detail.status.replace(/_/g, ' ') })}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.detail.priority')}</label>
                    <span>{t(`notifications.priorityLevel.${detail.priority}`, { defaultValue: detail.priority })}</span>
                  </div>
                  <div className="detail-item">
                    <label>{t('notifications.detail.releaseDate')}</label>
                    <span>{formatDate(detail.release_date)}</span>
                  </div>
                  <div className="detail-item" style={{ gridColumn: '1 / -1' }}>
                    <label>{t('notifications.modalShared.failureDescription')}</label>
                    <span>{detail.failure_description || t('notifications.common.emDash')}</span>
                  </div>
                </div>
              </div>
            )}
            {requireRoRegionForGdModal && regionBlocked && (
              <p className="notification-release-region-hint" role="status">
                {t('notifications.modalGd.selectHeaderRegion')}
              </p>
            )}
            <div className="notification-modal-footer">
              <button type="button" className="notification-btn-muted" onClick={onClose} disabled={!!releasing}>
                {t('notifications.common.cancel')}
              </button>
              <button
                type="button"
                className="notification-btn-outline"
                onClick={() => {
                  setError(null);
                  setCountryQuery('');
                  setStep(2);
                }}
                disabled={detailLoading || !detail || !!detailError || regionBlocked}
              >
                {t('notifications.modalGd.nextRecipients')}
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {error && <div className="notification-modal-error">{error}</div>}
            <p className="notification-release-step2-intro">
              {t('notifications.modalGd.intro')}
            </p>
            <div className="notification-modal-field-full" style={{ marginBottom: 12 }}>
              <label htmlFor="release-gd-external-emails" className="notification-modal-section-title" style={{ fontSize: 14 }}>
                {t('notifications.modalGd.externalEmailsLabel', { defaultValue: 'External email addresses (optional)' })}
              </label>
              <textarea
                id="release-gd-external-emails"
                className="notification-release-country-search-input"
                style={{ minHeight: 72, width: '100%', resize: 'vertical' }}
                placeholder={t('notifications.modalGd.externalEmailsPlaceholder', {
                  defaultValue: 'One per line, or comma-separated (e.g. warehouse@example.com)',
                })}
                value={externalEmailsInput}
                onChange={(e) => setExternalEmailsInput(e.target.value)}
                autoComplete="off"
              />
            </div>
            {countriesLoading ? (
              <p className="notification-recipient-loading">{t('notifications.modalGd.loadingCountries')}</p>
            ) : (
              <>
                <div className="notification-release-country-search">
                  <label htmlFor="release-gd-country-search" className="sr-only">
                    {t('notifications.modalGd.searchCountriesPlaceholder')}
                  </label>
                  <input
                    id="release-gd-country-search"
                    type="search"
                    className="notification-release-country-search-input"
                    placeholder={t('notifications.modalGd.searchCountriesPlaceholder')}
                    value={countryQuery}
                    onChange={(e) => setCountryQuery(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                {countries.length > 0 && (
                  <div className="notification-release-country-select-actions">
                    <button
                      type="button"
                      className="notification-release-select-all-btn"
                      disabled={filteredCountries.length === 0}
                      onClick={toggleSelectAllFiltered}
                    >
                      {allFilteredSelected
                        ? t('notifications.modalGd.deselectAllVisible')
                        : t('notifications.modalGd.selectAllVisible')}
                    </button>
                  </div>
                )}
                <ul className="checkbox-list notification-release-checkbox-list">
                  {filteredCountries.map((c) => {
                    const alreadyReleased = !!c.already_released;
                    const checked = alreadyReleased || selected.includes(c.country_name);
                    return (
                      <li key={c.id}>
                        <label
                          className={`checkbox-list-option-label${alreadyReleased ? ' checkbox-list-option-label--disabled' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={alreadyReleased}
                            onChange={() => toggle(c.country_name, alreadyReleased)}
                          />
                          <span>
                            {c.country_name}
                            {alreadyReleased
                              ? ` (${t('notifications.modalGd.alreadyReleased', { defaultValue: 'Already released' })})`
                              : ''}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {!countriesLoading && countries.length > 0 && filteredCountries.length === 0 && (
                  <p className="notification-recipient-loading">{t('notifications.modalGd.noCountryMatch')}</p>
                )}
              </>
            )}
            <div className="notification-modal-footer">
              <button
                type="button"
                className="notification-btn-muted"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                disabled={releasing}
              >
                {t('notifications.common.back')}
              </button>
              <button type="button" className="notification-btn-muted" onClick={onClose} disabled={releasing}>
                {t('notifications.common.cancel')}
              </button>
              <button
                type="button"
                className="notification-btn-solid"
                onClick={handleRelease}
                disabled={
                  releasing ||
                  countriesLoading ||
                  (selected.length === 0 && parseExternalEmails(externalEmailsInput).length === 0)
                }
              >
                {releasing
                  ? t('notifications.modalShared.releasing')
                  : t('notifications.modalGd.release', { count: selected.length + parseExternalEmails(externalEmailsInput).length })}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
    <NotificationResultDialog
      open={resultOpen}
      variant="success"
      message={resultMessage}
      onDismiss={handleResultDismiss}
    />
    </>
  );
};

export default ReleaseToGDModal;
