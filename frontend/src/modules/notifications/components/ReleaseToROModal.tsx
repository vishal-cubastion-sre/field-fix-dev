import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { format, parseISO } from 'date-fns';
import { X } from 'lucide-react';
import { api, CampaignNotificationDetail, type FieldFixScopeQuery } from '../../../lib/api';
import NotificationResultDialog from './NotificationResultDialog';
import '../styles/Notifications.css';

interface ReleaseToROModalProps {
  notificationId: number;
  onClose: () => void;
  onComplete: () => void;
  /** When set, region list is limited to WSC regions on this field fix. */
  fieldFixId?: string | null;
  /** RO/GD portal scope for field-fix API access checks. */
  fieldFixScope?: FieldFixScopeQuery;
  /** Field-fix flows: open directly on region selection (skip summary step). */
  startAtRecipientStep?: boolean;
}

const ReleaseToROModal: React.FC<ReleaseToROModalProps> = ({
  notificationId,
  onClose,
  onComplete,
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

  const [regions, setRegions] = useState<{ id: number; regioncenter_name: string }[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [regionsLoading, setRegionsLoading] = useState(false);
  const [releasing, setReleasing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [resultMessage, setResultMessage] = useState('');
  const completeAfterResultRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const data = await api.campaignNotifications.getById(notificationId);
        if (!cancelled) setDetail(data);
      } catch {
        if (!cancelled) setDetailError(t('notifications.modalRo.loadFailed'));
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
    const loadRegions = async () => {
      setRegionsLoading(true);
      try {
        const data =
          fieldFixId != null && String(fieldFixId).trim() !== ''
            ? await api.fieldFixes.getFieldFixCampaignNotificationRegions(fieldFixId, fieldFixScope)
            : await api.campaignNotifications.getAvailableRegions();
        if (!cancelled) setRegions(data as { id: number; regioncenter_name: string }[]);
      } catch {
        if (!cancelled) setError(t('notifications.modalRo.loadRegionsFailed'));
      } finally {
        if (!cancelled) setRegionsLoading(false);
      }
    };
    loadRegions();
    return () => {
      cancelled = true;
    };
  }, [step, fieldFixId, fieldFixScope]);

  const toggle = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((r) => r !== name) : [...prev, name]
    );
  };

  const handleRelease = async () => {
    if (selected.length === 0) {
      setError(t('notifications.modalRo.selectOneRegion'));
      return;
    }
    setReleasing(true);
    setError(null);
    try {
      const result = await api.campaignNotifications.releaseToRO(notificationId, selected);
      setResultMessage(t('notifications.detail.alertReleasedRo', { count: result.targetCount }));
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
        aria-labelledby="release-ro-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="notification-modal-header">
          <h2 id="release-ro-title" className="notification-modal-title">
            {t('notifications.modalRo.title')}
          </h2>
          <button type="button" className="notification-modal-close" onClick={() => !releasing && onClose()} aria-label={t('notifications.common.close')}>
            <X size={22} />
          </button>
        </div>

        <div className="notification-modal-progress">
          <p className="notification-modal-step-label">
            {step === 1 ? t('notifications.modalRo.step1Label') : t('notifications.modalRo.step2Label')}
          </p>
          <div className="notification-modal-progress-track">
            <div className="notification-modal-progress-fill" style={{ width: step === 1 ? '50%' : '100%' }} />
          </div>
        </div>

        {step === 1 && (
          <>
            {detailError && <div className="notification-modal-error">{detailError}</div>}
            {detailLoading && <p className="notification-recipient-loading">{t('notifications.modalRo.loadingNotification')}</p>}
            {!detailLoading && detail && (
              <div className="notification-modal-section notification-release-summary">
                <h3 className="notification-modal-section-title">{t('notifications.modalRo.summaryTitle')}</h3>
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
            <div className="notification-modal-footer">
              <button type="button" className="notification-btn-muted" onClick={onClose} disabled={!!releasing}>
                {t('notifications.common.cancel')}
              </button>
              <button
                type="button"
                className="notification-btn-outline"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                disabled={detailLoading || !detail || !!detailError}
              >
                {t('notifications.modalRo.nextRecipients')}
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            {error && <div className="notification-modal-error">{error}</div>}
            <p className="notification-release-step2-intro">
              {t('notifications.modalRo.intro')}
            </p>
            {regionsLoading ? (
              <p className="notification-recipient-loading">{t('notifications.modalRo.loadingRegions')}</p>
            ) : (
              <ul className="checkbox-list notification-release-checkbox-list">
                {regions.map((r) => (
                  <li key={r.id}>
                    <label className="checkbox-list-option-label">
                      <input
                        type="checkbox"
                        checked={selected.includes(r.regioncenter_name)}
                        onChange={() => toggle(r.regioncenter_name)}
                      />
                      <span>{r.regioncenter_name}</span>
                    </label>
                  </li>
                ))}
              </ul>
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
                disabled={releasing || selected.length === 0 || regionsLoading}
              >
                {releasing
                  ? t('notifications.modalShared.releasing')
                  : t('notifications.modalRo.release', { count: selected.length })}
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

export default ReleaseToROModal;
