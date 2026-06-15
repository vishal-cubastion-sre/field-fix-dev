import { useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import { FieldFix } from "../../App";
import { Button } from "./ui/button";
import {
  FileDown,
  Search,
  RotateCcw,
  PauseCircle,
  Clock,
  Save,
  Archive,
  FileText,
  Plus,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Pagination from "../../components/common/Pagination";
import type { FieldFixListChildProps } from "./field-fix/FieldFixListRoute";
import { tabCountForViewType } from "../lib/fieldFixListViews";
import { useAuth } from "../../context/AuthContext";
import "../../modules/user-management/styles/Common.css";
import "../../modules/user-management/pages/ManageUsers.css";
import "./FieldFixList.css";
import { PageHeader, PagePanel } from "./layout";
import {
  formatFieldFixCampaignType,
  formatFieldFixListStatusForRow,
} from "../utils/fieldFixListI18n";
import { FieldFixListDataGrid } from "./field-fix/FieldFixListDataGrid";
import { buildFieldFixListColumnFilterBundle } from "./field-fix/fieldFixListColumnFilterBundle";

type TabItem = {
  id: string;
  label: string;
  count?: number;
  to: string;
  active: boolean;
  icon: LucideIcon;
};

export function FieldFixList({
  viewType,
  onUpdate: _onUpdate,
  onViewDetail,
  listQuery,
}: FieldFixListChildProps) {
  const { hasPermission } = useAuth();
  const { t } = useTranslation();
  const {
    items,
    total,
    currentPage,
    totalPages,
    endIndex,
    tabCounts,
    searchQuery,
    setSearchQuery,
    setPage,
    exportCsv,
    clearAllFilters,
  } = listQuery;

  const columnFilterBundle = buildFieldFixListColumnFilterBundle(listQuery);

  const tabs: TabItem[] = useMemo(
    () =>
      [
        {
          id: "all",
          label: t("fieldFix.tabAllFieldFix"),
          count: tabCountForViewType(tabCounts, "all-field-fix"),
          to: "/field-fixes",
          active: viewType === "all-field-fix",
          icon: FileText,
          permission: "FIELD_FIX",
        },
        {
          id: "hold",
          label: t("fieldFix.tabOnHold"),
          count: tabCountForViewType(tabCounts, "hold-field-fix"),
          to: "/hold",
          active: viewType === "hold-field-fix",
          icon: PauseCircle,
          permission: "ON_HOLD_FIELD_FIX",
        },
        {
          id: "saved",
          label: t("fieldFix.tabSavedDrafts"),
          count: tabCountForViewType(tabCounts, "saved-field-fix"),
          to: "/drafts",
          active: viewType === "saved-field-fix",
          icon: Save,
          permission: "SAVED_FIELD_FIX",
        },
        {
          id: "pending",
          label: t("fieldFix.tabPendingApproval"),
          count: tabCountForViewType(tabCounts, "pending-approval-field-fix"),
          to: "/approvals",
          active: viewType === "pending-approval-field-fix",
          icon: Clock,
          permission: "PENDING_FOR_APPROVAL",
        },
        {
          id: "returned",
          label: t("fieldFix.tabReturned"),
          count: tabCountForViewType(tabCounts, "returned-field-fix"),
          to: "/returned",
          active: viewType === "returned-field-fix",
          icon: RotateCcw,
          permission: "RETURNED_FIELD_FIX",
        },
        {
          id: "archived",
          label: t("fieldFix.tabArchived"),
          count: tabCountForViewType(tabCounts, "archived-field-fix"),
          to: "/archived",
          active: viewType === "archived-field-fix",
          icon: Archive,
          permission: "ARCHIVED_FIELD_FIX",
        },
        {
          id: "released",
          label: t("fieldFix.tabReleased"),
          count: tabCountForViewType(tabCounts, "released-field-fix"),
          to: "/released",
          active: viewType === "released-field-fix",
          icon: FileText,
          permission: "RELEASED_FIELD_FIX",
        },
      ]
        .filter((tab) => hasPermission(tab.permission, "read_only"))
        .map(({ permission: _permission, ...tab }) => tab),
    [tabCounts, hasPermission, viewType, t]
  );

  const getStatusBadgeVariant = (status: string): "draft" | "pending" | "released" | "returned" | "onHold" | "default" => {
    switch (status) {
      case "released":
        return "released";
      case "pending_fa_staff":
      case "pending_pst_l4":
      case "pending_qm_l4":
      case "pending_qm_l3":
      case "pending_cshq":
      case "pending_cs_approval":
      case "pending_rc":
      case "pending_gd":
        return "pending";
      case "draft":
        return "draft";
      case "returned":
      case "returned_to_creator":
        return "returned";
      case "hold":
        return "onHold";
      default:
        return "default";
    }
  };

  const getStatusLabel = (ff: FieldFix) => formatFieldFixListStatusForRow(ff, t);
  const isReleasedView = viewType === "released-field-fix";
  const isOnHoldView = viewType === "hold-field-fix" || viewType === "on-hold-field-fix";
  const usesFigmaWideHeaders = isReleasedView || isOnHoldView;

  const searchPlaceholder = usesFigmaWideHeaders ? t("fieldFix.searchFieldFixName") : t("fieldFix.searchNameCftWsc");

  return (
    <div className="manage-users-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader
          className="field-fix-list-page-header mb-5 px-0"
          headerRowClassName="field-fix-list-title-row w-full"
          titleClassName="field-fix-page-title flex flex-wrap items-baseline gap-x-2 gap-y-1"
          title={
            <>
              <span>{t("fieldFix.listTitle")}</span>
              <span className="field-fix-title-count">
                {total === 1
                  ? t("fieldFix.listCountOne", { count: total })
                  : t("fieldFix.listCountMany", { count: total })}
              </span>
            </>
          }
          trailing={
            hasPermission("CREATE_NEW_FIELD_FIX", "read_only") ? (
              <Link to="/create" className="new-user-button inline-flex items-center gap-1.5">
                <Plus className="h-4 w-4 shrink-0" strokeWidth={2.5} />
                {t("dashboard.newFieldFix")}
              </Link>
            ) : null
          }
        />

        <div className="user-management-tabs field-fix-status-tabs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <Link
                key={tab.id}
                to={tab.to}
                className={`tab-button ${tab.active ? "active" : ""}`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                {tab.label}
                {tab.count !== undefined && (
                  <span className={tab.active ? "" : "text-inherit opacity-80"}>({tab.count})</span>
                )}
              </Link>
            );
          })}
        </div>

        <div className="users-controls">
          <div className="search-container field-fix-search-grow">
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
          </div>
          <div className="controls-right">
            {!usesFigmaWideHeaders && (
              <Button variant="outline" type="button" className="h-10 px-4 border-[#E7E7E7] text-slate-700 bg-white hover:bg-slate-50 gap-2 font-medium rounded-lg shrink-0">
                <span className="h-2 w-2 rounded-full bg-green-500" aria-hidden />
                {t("fieldFix.syncWithFalcon")}
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            )}
            <button type="button" className="clear-button" onClick={clearAllFilters}>
              {t("dashboard.clear")}
            </button>
            <button type="button" className="field-fix-export-button" onClick={() => void exportCsv()}>
              <FileDown className="h-4 w-4 shrink-0" />
              {t("fieldFix.listExport")}
            </button>
          </div>
        </div>

        <FieldFixListDataGrid
          layout={usesFigmaWideHeaders ? "wide" : "compact"}
          paginatedList={items}
          onViewDetail={onViewDetail}
          getStatusBadgeVariant={getStatusBadgeVariant}
          getStatusLabel={getStatusLabel}
          columnFilterBundle={columnFilterBundle}
        />

        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalRecords={total}
          endIndex={endIndex}
          onPageChange={setPage}
        />
      </PagePanel>
    </div>
  );
}
