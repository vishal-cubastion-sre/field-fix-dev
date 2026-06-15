import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { api, fieldFixScopeForPortal, type CampaignNotification, type DBFieldFix } from "../../../lib/api";

/** Same values as notification create `CFT_TEAMS` / field fix `cft_type` (not aggregate display names). */
const NOTIFICATION_CFT_TEAM_OPTIONS = ["Chassis", "Powertrain", "Body", "Electrical", "Other"] as const;

function notificationCftTeamFromFieldFix(ff: DBFieldFix): string {
  const raw = (ff.cft_type || "").trim();
  if (!raw) return "";
  const hit = NOTIFICATION_CFT_TEAM_OPTIONS.find((o) => o.toLowerCase() === raw.toLowerCase());
  return hit ?? "";
}
import {
  canAccessFieldFixNotifications,
  canCreateFieldFixNotifications,
} from "../../../modules/notifications/utils/fieldFixNotificationAccess";
import type { UserRole } from "../../App";
import { useAuth } from "../../../context/AuthContext";
import NotificationCreateModal from "../../../modules/notifications/components/NotificationCreateModal";
import { FieldFixNotificationDetail } from "./FieldFixNotificationDetail";
import NotificationListToolbar from "../../../modules/notifications/components/NotificationListToolbar";
import NotificationTable from "../../../modules/notifications/components/NotificationTable";
import NotificationPaginationBar from "../../../modules/notifications/components/NotificationPaginationBar";
import ReleaseToROModal from "../../../modules/notifications/components/ReleaseToROModal";
import ReleaseToGDModal from "../../../modules/notifications/components/ReleaseToGDModal";
import { PageHeader, PagePanel } from "../layout";
import "../../../modules/user-management/styles/Common.css";
import "../../../modules/notifications/styles/Notifications.css";

const PAGE_SIZE = 10;

export interface FieldFixNotificationsPageProps {
  userRole: UserRole;
  roRegionId?: string | null;
  gdCountry?: string | null;
}

export function FieldFixNotificationsPage({ userRole, roRegionId = null, gdCountry = null }: FieldFixNotificationsPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { id: fieldFixId, notificationId } = useParams<{ id: string; notificationId?: string }>();
  const [fieldFix, setFieldFix] = useState<DBFieldFix | null>(null);
  const [list, setList] = useState<CampaignNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [releaseRcForId, setReleaseRcForId] = useState<number | null>(null);
  const [releaseGdForId, setReleaseGdForId] = useState<number | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const listPath = fieldFixId ? `/field-fixes/${fieldFixId}/notifications` : "/field-fixes";
  const overviewPath = fieldFixId ? `/field-fixes/${fieldFixId}` : "/field-fixes";

  const canAccess = canAccessFieldFixNotifications(userRole, hasPermission);
  const canCreate = canCreateFieldFixNotifications(userRole, hasPermission);

  useEffect(() => {
    if (!canAccess) {
      navigate(overviewPath, { replace: true });
    }
  }, [canAccess, navigate, overviewPath]);

  const fieldFixScope = useMemo(
    () => fieldFixScopeForPortal(userRole, roRegionId, gdCountry),
    [userRole, roRegionId, gdCountry],
  );

  const loadFieldFix = useCallback(async () => {
    if (!fieldFixId) return;
    try {
      const ff = await api.fieldFixes.getById(fieldFixId, fieldFixScope);
      setFieldFix(ff);
    } catch {
      setFieldFix(null);
    }
  }, [fieldFixId, fieldFixScope]);

  const loadList = useCallback(async () => {
    if (!fieldFixId) return;
    setLoading(true);
    setListError(null);
    try {
      const rows = await api.fieldFixes.getCampaignNotifications(fieldFixId, fieldFixScope);
      setList(rows);
    } catch (e: unknown) {
      setListError(e instanceof Error ? e.message : "Failed to load notifications");
      setList([]);
    } finally {
      setLoading(false);
    }
  }, [fieldFixId, fieldFixScope]);

  useEffect(() => {
    void loadFieldFix();
  }, [loadFieldFix]);

  useEffect(() => {
    if (notificationId && notificationId !== "new") return;
    void loadList();
  }, [fieldFixId, notificationId, loadList]);

  /** Legacy URL `/field-fixes/:id/notifications/new` → list + open create modal (CS or RO) */
  useEffect(() => {
    if (notificationId !== "new") return;
    navigate(listPath, { replace: true });
    if (canCreate) {
      setCreateModalOpen(true);
    }
  }, [notificationId, listPath, navigate, canCreate]);

  const typeOptions = useMemo(() => {
    const s = new Set<string>();
    list.forEach((n) => {
      if (n.notification_type) s.add(n.notification_type);
    });
    return Array.from(s).sort();
  }, [list]);

  const filtered = useMemo(() => {
    let rows = [...list];
    const q = searchInput.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (n) =>
          String(n.notification_id).includes(q) ||
          (n.title && n.title.toLowerCase().includes(q)) ||
          (n.cft_number && n.cft_number.toLowerCase().includes(q))
      );
    }
    if (typeFilter) {
      rows = rows.filter((n) => n.notification_type === typeFilter);
    }
    if (statusFilter) {
      rows = rows.filter((n) => n.status === statusFilter);
    }
    return rows;
  }, [list, searchInput, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, filtered.length);
  const displayedRows = filtered.slice(start, end);

  useEffect(() => {
    setPage(1);
  }, [searchInput, typeFilter, statusFilter]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleClear = () => {
    setSearchInput("");
    setTypeFilter("");
    setStatusFilter("");
    setFilterOpen(false);
  };

  const exportCsv = () => {
    const headers = [
      t("notifications.csv.id"),
      t("notifications.csv.type"),
      t("notifications.csv.cftNo"),
      t("notifications.csv.cftTeam"),
      t("notifications.csv.title"),
      t("notifications.csv.failureDescription"),
      t("notifications.csv.status"),
      t("notifications.csv.releaseDate"),
    ];
    const escape = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      headers.join(","),
      ...filtered.map((n) =>
        [
          n.notification_id,
          n.notification_type,
          n.cft_number,
          n.cft_team,
          n.title,
          (n.failure_description || "").split("\n")[0],
          n.status,
          n.release_date || "",
        ]
          .map((c) => escape(String(c ?? "")))
          .join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `field-fix-notifications-${fieldFixId ?? "export"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const canUseSendDraft = canCreate;

  const fieldFixSendTarget: "ro" | "gd" =
    userRole === "ro" ? "gd" : userRole === "cshq" || userRole === "cs_approver" ? "ro" : "ro";

  const sendDraftLabel =
    fieldFixSendTarget === "gd"
      ? t("notifications.fieldFix.listSendActionGd")
      : t("notifications.fieldFix.listSendAction");

  const initialForm = useMemo(() => {
    if (!fieldFix) return undefined;
    const ws = (fieldFix.work_summary || "").trim();
    const wd = (fieldFix.work_description || "").trim();
    return {
      title: fieldFix.name || "",
      cft_number: fieldFix.cft_number || "",
      cft_team: notificationCftTeamFromFieldFix(fieldFix),
      failure_description: wd || ws || "",
    };
  }, [fieldFix]);

  if (!fieldFixId) {
    return <div className="p-8 text-center text-muted-foreground">Invalid field fix.</div>;
  }

  if (!canAccess) {
    return null;
  }

  if (notificationId && notificationId !== "new") {
    return (
      <div className="notification-module-container">
        <PagePanel className="user-management-wrapper">
          <PageHeader title={t("notifications.fieldFix.detail.pageTitle")} />
          <div className="mapping-content">
            <div className="notification-page-inner">
              <FieldFixNotificationDetail
                fieldFixId={fieldFixId}
                notificationId={notificationId}
                listPath={listPath}
                userRole={userRole}
                roRegionId={roRegionId}
                gdCountry={gdCountry}
              />
            </div>
          </div>
        </PagePanel>
      </div>
    );
  }

  return (
    <div className="notification-module-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader title={t("notifications.pageTitle")} />

        <div className="mapping-content">
          <div className="notification-page-inner">
            <div className="notification-list-card">
              <div className="mb-3">
                <button type="button" className="notification-detail-back-btn" onClick={() => navigate(overviewPath)}>
                  <ArrowLeft size={16} aria-hidden />
                  {t("notifications.detail.viewFieldFix", { defaultValue: "View Field Fix" })}
                </button>
              </div>

              {listError && <div className="notification-modal-error mb-3">{listError}</div>}

              {loading ? null : (
                <>
                  <NotificationListToolbar
                    title={t("notifications.pageTitle")}
                    subtitle={fieldFix?.name ?? undefined}
                    recordCount={filtered.length}
                    searchValue={searchInput}
                    onSearchChange={setSearchInput}
                    onClear={handleClear}
                    onExport={exportCsv}
                    showNewButton={canCreate}
                    onNew={() => setCreateModalOpen(true)}
                    filterOpen={filterOpen}
                    onFilterToggle={() => setFilterOpen((o) => !o)}
                    filterPanel={
                      <div className="notification-filter-grid">
                        <div>
                          <label>{t("notifications.filter.type")}</label>
                          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
                            <option value="">{t("notifications.filter.allTypes")}</option>
                            {typeOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label>{t("notifications.filter.status")}</label>
                          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                            <option value="">{t("notifications.filter.allStatuses")}</option>
                            <option value="draft">{t("notifications.status.draft")}</option>
                            <option value="released_to_cs">{t("notifications.status.released_to_cs")}</option>
                            <option value="released_to_rc">{t("notifications.status.released_to_rc")}</option>
                            <option value="partially_released_to_gd">
                              {t("notifications.status.partially_released_to_gd", {
                                defaultValue: "Partially released to GD",
                              })}
                            </option>
                            <option value="released_to_gd">{t("notifications.status.released_to_gd")}</option>
                            <option value="completed">{t("notifications.status.completed")}</option>
                          </select>
                        </div>
                      </div>
                    }
                  />

                  <NotificationTable
                    variant="creator"
                    rows={displayedRows}
                    onRowClick={(n) => navigate(`${listPath}/${n.notification_id}`)}
                    onSendDraft={
                      canUseSendDraft
                        ? (id) =>
                            fieldFixSendTarget === "gd" ? setReleaseGdForId(id) : setReleaseRcForId(id)
                        : undefined
                    }
                    sendDraftLabel={sendDraftLabel}
                    onReleaseToGd={userRole === "ro" ? (id) => setReleaseGdForId(id) : undefined}
                  />

                  <NotificationPaginationBar
                    currentPage={safePage}
                    totalPages={totalPages}
                    totalRecords={filtered.length}
                    endIndex={end}
                    onPageChange={setPage}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </PagePanel>

      {releaseRcForId != null && (
        <ReleaseToROModal
          notificationId={releaseRcForId}
          fieldFixId={fieldFixId}
          fieldFixScope={fieldFixScope}
          startAtRecipientStep
          onClose={() => setReleaseRcForId(null)}
          onComplete={() => {
            setReleaseRcForId(null);
            void loadList();
          }}
        />
      )}

      {releaseGdForId != null && (
        <ReleaseToGDModal
          notificationId={releaseGdForId}
          fieldFixId={fieldFixId}
          fieldFixScope={fieldFixScope}
          startAtRecipientStep
          onClose={() => setReleaseGdForId(null)}
          onComplete={() => {
            setReleaseGdForId(null);
            void loadList();
          }}
          roRegionId={roRegionId ?? null}
          requireRoRegionForGdModal={false}
        />
      )}

      {canCreate && (
        <NotificationCreateModal
          open={createModalOpen}
          fieldFixId={fieldFixId}
          userRole={userRole}
          roRegionId={roRegionId}
          gdCountry={gdCountry}
          initialForm={initialForm}
          onClose={() => setCreateModalOpen(false)}
          onSuccess={() => {
            setCreateModalOpen(false);
            void loadList();
          }}
        />
      )}
    </div>
  );
}
