import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import DOMPurify from "dompurify";
import { ArrowLeft, Download } from "lucide-react";
import { format, parseISO } from "date-fns";
import { api, type CampaignNotificationDetail } from "../../../lib/api";
import { parsePositiveIntId } from "../../../utils/parseRouteId";
import type { UserRole } from "../../App";
import CascadeTimeline from "../../../modules/notifications/components/CascadeTimeline";
import NotificationContentLocaleViewer from "../../../modules/notifications/components/NotificationContentLocaleViewer";
import "../../../modules/notifications/styles/Notifications.css";

export interface FieldFixNotificationDetailProps {
  fieldFixId: string;
  notificationId: string;
  listPath: string;
  userRole: UserRole;
  roRegionId?: string | null;
  gdCountry?: string | null;
}

function formatDetailDate(d: string | null | undefined): string {
  if (!d) return "—";
  try {
    const date = d.includes("T") ? parseISO(d) : new Date(d);
    if (Number.isNaN(date.getTime())) return "—";
    return format(date, "dd/MM/yyyy");
  } catch {
    return "—";
  }
}

function formatDetailDateTime(d: string | null | undefined): string {
  if (!d) return "—";
  try {
    const date = d.includes("T") ? parseISO(d) : new Date(d);
    if (Number.isNaN(date.getTime())) return "—";
    return format(date, "dd/MM/yyyy HH:mm");
  } catch {
    return "—";
  }
}

export function FieldFixNotificationDetail({
  fieldFixId,
  notificationId,
  listPath,
  gdCountry = null,
}: FieldFixNotificationDetailProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<CampaignNotificationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const numericId = parsePositiveIntId(notificationId);

  const loadDetail = useCallback(async () => {
    if (numericId == null) {
      setError(t("notifications.detail.notFound"));
      setDetail(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.campaignNotifications.getById(numericId, {
        gdCountry: gdCountry || undefined,
      });
      setDetail(data);
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : t("notifications.detail.loadFailed"));
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [numericId, gdCountry, t]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const fieldFixMismatch = useMemo(() => {
    if (!detail) return false;
    const fid = detail.field_fix_id;
    if (fid == null) return true;
    return String(fid) !== String(fieldFixId);
  }, [detail, fieldFixId]);

  const handleDownloadDocument = async (docId: number, fileName: string) => {
    if (numericId == null || !Number.isFinite(docId)) return;
    try {
      setDownloadError(null);
      await api.campaignNotifications.downloadDocumentToFile(numericId, docId, fileName);
    } catch (e: unknown) {
      setDownloadError(e instanceof Error ? e.message : t("notifications.detail.loadFailed"));
    }
  };

  const handleDownloadVinList = async () => {
    if (numericId == null) return;
    try {
      setDownloadError(null);
      await api.campaignNotifications.downloadVinListToFile(
        numericId,
        detail?.vin_list_file_name || undefined,
      );
    } catch (e: unknown) {
      setDownloadError(e instanceof Error ? e.message : t("notifications.detail.loadFailed"));
    }
  };

  if (loading) return null;

  if (error || !detail) {
    return (
      <div className="notification-detail-error">
        <p>{error || t("notifications.detail.notFound")}</p>
        <button type="button" className="notification-detail-back-btn mt-3" onClick={() => navigate(listPath)}>
          <ArrowLeft size={16} aria-hidden />
          {t("notifications.detail.backToList")}
        </button>
      </div>
    );
  }

  if (fieldFixMismatch) {
    return (
      <div className="notification-detail-error">
        <p>{t("notifications.fieldFix.detail.wrongFieldFix")}</p>
        <button type="button" className="notification-detail-back-btn mt-3" onClick={() => navigate(listPath)}>
          <ArrowLeft size={16} aria-hidden />
          {t("notifications.detail.backToList")}
        </button>
      </div>
    );
  }

  const releases = detail.releases ?? [];
  const hasHtmlContent =
    Boolean(detail.display_content_html?.trim()) ||
    Boolean(
      detail.content_locales &&
        typeof detail.content_locales === "object" &&
        Object.values(detail.content_locales).some((v) => typeof v === "string" && v.trim())
    );
  const hasDescription = Boolean(detail.failure_description?.trim());
  const hasDocuments = Boolean(detail.documents && detail.documents.length > 0);
  const showRightColumn = hasHtmlContent || hasDescription || hasDocuments;

  return (
    <>
      <div className="mb-3">
        <button type="button" className="notification-detail-back-btn" onClick={() => navigate(listPath)}>
          <ArrowLeft size={16} aria-hidden />
          {t("notifications.detail.backToList")}
        </button>
      </div>

      <div className="notification-list-card p-4 sm:p-6">
        {downloadError && (
          <p className="notification-detail-error mb-3" role="alert">
            {downloadError}
          </p>
        )}
        <header className="notification-detail-header mb-4 border-b border-gray-100 pb-4">
          <div className="notification-detail-header-main">
            <div className="notification-detail-title-block">
              <h1 className="notification-detail-title text-xl">{detail.title}</h1>
              <p className="notification-detail-meta text-sm">
                {t("notifications.detail.metaLine", {
                  id: detail.notification_id,
                  type: detail.notification_type || "—",
                })}
              </p>
            </div>
          </div>
          <div className="notification-detail-header-actions mt-3 flex flex-wrap items-center gap-2">
            <span className={`status-badge ${detail.status} notification-detail-status-badge`}>
              {t(`notifications.status.${detail.status}`, { defaultValue: detail.status.replace(/_/g, " ") })}
            </span>
          </div>
        </header>

      <section className="notification-detail-panel notification-detail-flow-panel mb-6">
        <h2 className="notification-detail-section-title">{t("notifications.detail.flowTitle")}</h2>
        <CascadeTimeline
          status={detail.status}
          releases={releases}
          fieldFixFlow={Boolean(detail.field_fix_id)}
        />
      </section>

      <div className={`notification-detail-two-col${showRightColumn ? "" : " notification-detail-two-col--single"}`}>
        <section className="notification-detail-panel notification-detail-metadata-panel">
          <h2 className="notification-detail-section-title">{t("notifications.detail.detailsTitle")}</h2>
          <dl className="notification-detail-dl">
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.type")}</dt>
              <dd>{detail.notification_type}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.cftNumber")}</dt>
              <dd>{detail.cft_number || "—"}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.cftTeam")}</dt>
              <dd>{detail.cft_team || "—"}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.priority")}</dt>
              <dd>
                <span className={`priority-badge ${detail.priority}`}>
                  {t(`notifications.priorityLevel.${detail.priority}`, { defaultValue: detail.priority })}
                </span>
              </dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.region")}</dt>
              <dd>{detail.region || "—"}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.countries")}</dt>
              <dd>{detail.countries && detail.countries.length > 0 ? detail.countries.join(", ") : "—"}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.releaseDate")}</dt>
              <dd>{formatDetailDate(detail.release_date)}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.expiryDate")}</dt>
              <dd>{detail.expiry_date ? formatDetailDate(detail.expiry_date) : "—"}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.vinCount")}</dt>
              <dd>{detail.vin_count}</dd>
            </div>
            <div className="notification-detail-dl-row">
              <dt>{t("notifications.detail.pendingWith")}</dt>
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
                  <div
                    className={
                      hasHtmlContent
                        ? "notification-detail-content-block notification-detail-content-block--follow"
                        : "notification-detail-content-block"
                    }
                  >
                    <h2 className="notification-detail-section-title">{t("notifications.detail.descriptionTitle")}</h2>
                    <div className="notification-detail-content-surface">
                      <p className="notification-detail-description-text m-0">{detail.failure_description}</p>
                    </div>
                  </div>
                )}
              </section>
            )}

            {hasDocuments && numericId != null && (
              <section className="notification-detail-panel">
                <h2 className="notification-detail-section-title">
                  {t("notifications.detail.documentsTitle", { count: detail.documents!.length })}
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
                          aria-label={t("notifications.common.download")}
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
              {t("notifications.detail.vinList", {
                count: detail.vins?.length ?? detail.vin_count ?? 0,
              })}
            </h2>
            {detail.vin_list_file_path && numericId != null && (
              <div className="notification-detail-doc-actions">
                <button
                  type="button"
                  className="notification-detail-doc-icon-btn"
                  onClick={() => void handleDownloadVinList()}
                  aria-label={t("notifications.detail.downloadVinListFile")}
                >
                  <Download size={18} aria-hidden />
                </button>
                <span className="notification-detail-vin-file-name" title={detail.vin_list_file_name || undefined}>
                  {detail.vin_list_file_name || t("notifications.detail.vinListExcel")}
                </span>
              </div>
            )}
          </div>
          <div className="notification-detail-table-wrap">
            <table className="std-data-table notification-detail-data-table">
              <thead>
                <tr>
                  <th>{t("notifications.detail.vinColNo")}</th>
                  <th>{t("notifications.detail.vinColType")}</th>
                  <th>{t("notifications.detail.vinColVin")}</th>
                  <th>{t("notifications.detail.vinColEngineType")}</th>
                  <th>{t("notifications.detail.vinColEngineNo")}</th>
                  <th>{t("notifications.detail.vinColProductionDate")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.vins && detail.vins.length > 0 ? (
                  detail.vins.map((v, i) => (
                    <tr key={v.vin_id}>
                      <td>{i + 1}</td>
                      <td>{v.vehicle_type || "—"}</td>
                      <td className="notification-detail-cell-mono">{v.vin}</td>
                      <td>{v.engine_type || "—"}</td>
                      <td>{v.engine_no || "—"}</td>
                      <td>{formatDetailDate(v.production_date)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="notification-detail-table-empty">
                      {t("notifications.detail.vinListTableEmpty")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {releases.length > 0 && (
        <section className="notification-detail-panel notification-detail-full-width">
          <h2 className="notification-detail-section-title">
            {t("notifications.detail.releaseHistoryWithCount", { count: releases.length })}
          </h2>
          <div className="notification-detail-table-wrap">
            <table className="std-data-table notification-detail-data-table">
              <thead>
                <tr>
                  <th>{t("notifications.detail.rhFrom")}</th>
                  <th>{t("notifications.detail.rhTo")}</th>
                  <th>{t("notifications.detail.rhReleasedBy")}</th>
                  <th>{t("notifications.detail.rhRegions")}</th>
                  <th>{t("notifications.detail.rhCountries")}</th>
                  <th>{t("notifications.detail.rhDate")}</th>
                </tr>
              </thead>
              <tbody>
                {releases.map((r) => (
                  <tr key={r.id}>
                    <td>{r.from_role}</td>
                    <td>{r.to_role}</td>
                    <td>{r.released_by_name || "—"}</td>
                    <td>{r.target_regions?.join(", ") || "—"}</td>
                    <td>{r.target_countries?.join(", ") || "—"}</td>
                    <td>{formatDetailDateTime(r.release_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      </div>
    </>
  );
}
