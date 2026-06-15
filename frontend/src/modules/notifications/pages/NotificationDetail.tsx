import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DOMPurify from 'dompurify';
import { format, parseISO } from 'date-fns';
import { ArrowLeft, Download } from 'lucide-react';
import { api, CampaignNotificationDetail } from '../../../lib/api';
import { parsePositiveIntId } from '../../../utils/parseRouteId';
import CascadeTimeline from '../components/CascadeTimeline';
import NotificationContentLocaleViewer from '../components/NotificationContentLocaleViewer';
import '../styles/Notifications.css';

const NOTIFICATION_DETAIL_OUTER_CLASS =
  'notification-module-container w-full box-border px-4 pb-16 max-[640px]:px-3 max-[640px]:pb-12';

const NOTIFICATION_DETAIL_SHELL_CLASS =
  'w-full rounded-lg border border-gray-100 bg-white p-6 shadow-sm max-[640px]:p-4';

type NotificationDetailProps = {
  gdCountry?: string | null;
  /** When embedded under Field Fix notifications, use this id for API + downloads instead of route `:id`. */
  campaignNotificationId?: string | null;
  /** Override path for the "View field fix" link on the detail page. */
  fieldFixOverviewPath?: string | null;
  /** When set, the back-to-list button navigates here instead of /notifications. */
  embedListPath?: string | null;
};

function formatDetailDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    const date = d.includes('T') ? parseISO(d) : new Date(d);
    if (Number.isNaN(date.getTime())) return '—';
    return format(date, 'dd/MM/yyyy');
  } catch {
    return '—';
  }
}

function formatDetailDateTime(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    const date = d.includes('T') ? parseISO(d) : new Date(d);
    if (Number.isNaN(date.getTime())) return '—';
    return format(date, 'dd/MM/yyyy HH:mm');
  } catch {
    return '—';
  }
}

const NotificationDetail: React.FC<NotificationDetailProps> = ({
  gdCountry = null,
  campaignNotificationId = null,
  fieldFixOverviewPath = null,
  embedListPath = null,
}) => {
  const { t } = useTranslation();
  const { id: routeId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const notificationIdNum = parsePositiveIntId(
    campaignNotificationId != null && String(campaignNotificationId).trim() !== ''
      ? String(campaignNotificationId)
      : routeId,
  );
  const [detail, setDetail] = useState<CampaignNotificationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    if (notificationIdNum == null) {
      setError(t('notifications.detail.notFound'));
      setDetail(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.campaignNotifications.getById(notificationIdNum, {
        gdCountry: gdCountry || undefined,
      });
      setDetail(data);
      setError(null);
    } catch (e: any) {
      setError(e.message || t('notifications.detail.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [notificationIdNum, gdCountry, t]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleDownloadDocument = async (docId: number, fileName: string) => {
    if (notificationIdNum == null || !Number.isFinite(docId)) return;
    try {
      setDownloadError(null);
      await api.campaignNotifications.downloadDocumentToFile(notificationIdNum, docId, fileName);
    } catch (e: unknown) {
      setDownloadError(e instanceof Error ? e.message : t('notifications.detail.loadFailed'));
    }
  };

  const handleDownloadVinList = async () => {
    if (notificationIdNum == null) return;
    try {
      setDownloadError(null);
      await api.campaignNotifications.downloadVinListToFile(
        notificationIdNum,
        detail?.vin_list_file_name || undefined,
      );
    } catch (e: unknown) {
      setDownloadError(e instanceof Error ? e.message : t('notifications.detail.loadFailed'));
    }
  };

  const backToList = () => navigate('/notifications');

  if (loading) return null;

  if (error || !detail) {
    return (
      <div className={NOTIFICATION_DETAIL_OUTER_CLASS}>
        <div className={NOTIFICATION_DETAIL_SHELL_CLASS}>
          <div className="notification-detail-error">
            <p>{error || t('notifications.detail.notFound')}</p>
            <button type="button" className="notification-detail-back-btn" onClick={() => backToList()}>
              <ArrowLeft size={16} aria-hidden />
              {t('notifications.detail.backToList')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hasHtmlContent =
    Boolean(detail.display_content_html?.trim()) ||
    Boolean(
      detail.content_locales &&
        typeof detail.content_locales === 'object' &&
        Object.values(detail.content_locales).some((v) => typeof v === 'string' && v.trim())
    );
  const hasDescription = Boolean(detail.failure_description?.trim());
  const hasDocuments = Boolean(detail.documents && detail.documents.length > 0);
  const showRightColumn = hasHtmlContent || hasDescription || hasDocuments;

  const fieldFixNavPath =
    fieldFixOverviewPath ||
    (!embedListPath && detail.field_fix_id ? `/field-fixes/${detail.field_fix_id}` : null);

  return (
    <div className={NOTIFICATION_DETAIL_OUTER_CLASS}>
      <div className={NOTIFICATION_DETAIL_SHELL_CLASS}>
        {downloadError && (
          <p className="notification-detail-error mb-3" role="alert">
            {downloadError}
          </p>
        )}
        <header className="notification-detail-header">
          <div className="notification-detail-header-main">
            <button
              type="button"
              className="notification-detail-back-btn"
              onClick={() => backToList()}
            >
              <ArrowLeft size={16} aria-hidden />
              {t('notifications.detail.backToList')}
            </button>
            <div className="notification-detail-title-block">
              <h1 className="notification-detail-title">{detail.title}</h1>
              <p className="notification-detail-meta">
                {t('notifications.detail.metaLine', {
                  id: detail.notification_id,
                  type: detail.notification_type || '—',
                })}
              </p>
            </div>
          </div>
          <div className="notification-detail-header-actions">
            <span className={`status-badge ${detail.status} notification-detail-status-badge`}>
              {t(`notifications.status.${detail.status}`, { defaultValue: detail.status.replace(/_/g, ' ') })}
            </span>
          </div>
        </header>

        <section className="notification-detail-panel notification-detail-flow-panel">
          <h2 className="notification-detail-section-title">{t('notifications.detail.flowTitle')}</h2>
          <CascadeTimeline
            status={detail.status}
            releases={detail.releases}
            fieldFixFlow={Boolean(detail.field_fix_id)}
          />
        </section>

        <div className={`notification-detail-two-col${showRightColumn ? '' : ' notification-detail-two-col--single'}`}>
          <section className="notification-detail-panel notification-detail-metadata-panel">
            <h2 className="notification-detail-section-title">{t('notifications.detail.detailsTitle')}</h2>
            <dl className="notification-detail-dl">
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.type')}</dt>
                <dd>{detail.notification_type}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.cftNumber')}</dt>
                <dd>{detail.cft_number || '—'}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.cftTeam')}</dt>
                <dd>{detail.cft_team || '—'}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.priority')}</dt>
                <dd>
                  <span className={`priority-badge ${detail.priority}`}>
                    {t(`notifications.priorityLevel.${detail.priority}`, { defaultValue: detail.priority })}
                  </span>
                </dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.region')}</dt>
                <dd>{detail.region || '—'}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.countries')}</dt>
                <dd>{detail.countries && detail.countries.length > 0 ? detail.countries.join(', ') : '—'}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.releaseDate')}</dt>
                <dd>{formatDetailDate(detail.release_date)}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.expiryDate')}</dt>
                <dd>{detail.expiry_date ? formatDetailDate(detail.expiry_date) : '—'}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.vinCount')}</dt>
                <dd>{detail.vin_count}</dd>
              </div>
              <div className="notification-detail-dl-row">
                <dt>{t('notifications.detail.pendingWith')}</dt>
                <dd>{detail.pending_with}</dd>
              </div>
            </dl>
          </section>

          {showRightColumn && (
          <div className="notification-detail-right-stack">
            {(hasHtmlContent || hasDescription) && (
              <section className="notification-detail-panel">
                {hasHtmlContent && (
                  <NotificationContentLocaleViewer
                    contentLocales={detail.content_locales}
                    displayContentHtml={detail.display_content_html}
                    resolvedContentLocale={detail.resolved_content_locale}
                  />
                )}
                {hasDescription && (
                  <div className={hasHtmlContent ? 'notification-detail-content-block notification-detail-content-block--follow' : 'notification-detail-content-block'}>
                    <h2 className="notification-detail-section-title">{t('notifications.detail.descriptionTitle')}</h2>
                    <div className="notification-detail-content-surface">
                      <p className="notification-detail-description-text m-0">{detail.failure_description}</p>
                    </div>
                  </div>
                )}
              </section>
            )}

            {hasDocuments && notificationIdNum != null && (
              <section className="notification-detail-panel">
                <h2 className="notification-detail-section-title">
                  {t('notifications.detail.documentsTitle', { count: detail.documents!.length })}
                </h2>
                <ul className="notification-detail-doc-list">
                  {detail.documents!.map((doc) => (
                    <li key={doc.document_id} className="notification-detail-doc-row">
                      <span className="notification-detail-doc-name" title={doc.file_name}>
                        {doc.file_name}
                      </span>
                      <div className="notification-detail-doc-actions">
                        <button
                          type="button"
                          className="notification-detail-doc-icon-btn"
                          onClick={() => void handleDownloadDocument(doc.document_id, doc.file_name)}
                          aria-label={t('notifications.common.download')}
                        >
                          <Download size={18} aria-hidden />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          )}
        </div>

        {((detail.vins && detail.vins.length > 0) || Boolean(detail.vin_list_file_path)) && (
          <section className="notification-detail-panel notification-detail-full-width">
            <div className="notification-detail-vin-section-head">
              <h2 className="notification-detail-section-title notification-detail-section-title--inline">
                {t('notifications.detail.vinList', {
                  count: detail.vins?.length ?? detail.vin_count ?? 0,
                })}
              </h2>
              {detail.vin_list_file_path && notificationIdNum != null && (
                <div className="notification-detail-doc-actions">
                  <button
                    type="button"
                    className="notification-detail-doc-icon-btn"
                    onClick={() => void handleDownloadVinList()}
                    aria-label={t('notifications.detail.downloadVinListFile')}
                  >
                    <Download size={18} aria-hidden />
                  </button>
                  <span className="notification-detail-vin-file-name" title={detail.vin_list_file_name || undefined}>
                    {detail.vin_list_file_name || t('notifications.detail.vinListExcel')}
                  </span>
                </div>
              )}
            </div>
            <div className="notification-detail-table-wrap">
              <table className="std-data-table notification-detail-data-table">
                <thead>
                  <tr>
                    <th>{t('notifications.detail.vinColNo')}</th>
                    <th>{t('notifications.detail.vinColType')}</th>
                    <th>{t('notifications.detail.vinColVin')}</th>
                    <th>{t('notifications.detail.vinColEngineType')}</th>
                    <th>{t('notifications.detail.vinColEngineNo')}</th>
                    <th>{t('notifications.detail.vinColProductionDate')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.vins && detail.vins.length > 0 ? (
                    detail.vins.map((v, i) => (
                      <tr key={v.vin_id}>
                        <td>{i + 1}</td>
                        <td>{v.vehicle_type || '—'}</td>
                        <td className="notification-detail-cell-mono">{v.vin}</td>
                        <td>{v.engine_type || '—'}</td>
                        <td>{v.engine_no || '—'}</td>
                        <td>{formatDetailDate(v.production_date)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="notification-detail-table-empty">
                        {t('notifications.detail.vinListTableEmpty')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {detail.releases && detail.releases.length > 0 && (
          <section className="notification-detail-panel notification-detail-full-width">
            <h2 className="notification-detail-section-title">
              {t('notifications.detail.releaseHistoryWithCount', { count: detail.releases.length })}
            </h2>
            <div className="notification-detail-table-wrap">
              <table className="std-data-table notification-detail-data-table">
                <thead>
                  <tr>
                    <th>{t('notifications.detail.rhFrom')}</th>
                    <th>{t('notifications.detail.rhTo')}</th>
                    <th>{t('notifications.detail.rhReleasedBy')}</th>
                    <th>{t('notifications.detail.rhRegions')}</th>
                    <th>{t('notifications.detail.rhCountries')}</th>
                    <th>{t('notifications.detail.rhDate')}</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.releases.map((r) => (
                    <tr key={r.id}>
                      <td>{r.from_role}</td>
                      <td>{r.to_role}</td>
                      <td>{r.released_by_name || '—'}</td>
                      <td>{r.target_regions?.join(', ') || '—'}</td>
                      <td>{r.target_countries?.join(', ') || '—'}</td>
                      <td>{formatDetailDateTime(r.release_date)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};

export default NotificationDetail;
