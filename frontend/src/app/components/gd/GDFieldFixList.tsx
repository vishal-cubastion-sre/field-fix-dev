import { useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { FieldFix } from "../../App";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import {
  FileDown,
  Search,
  Filter,
  PauseCircle,
  Archive,
  FileText,
  CheckCircle2,
  Send,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import Pagination from "../../../components/common/Pagination";
import type { FieldFixListChildProps } from "../field-fix/FieldFixListRoute";
import { useAuth } from "../../../context/AuthContext";
import "../../../modules/user-management/styles/Common.css";
import "../../../modules/user-management/pages/ManageUsers.css";
import "../FieldFixList.css";
import { PageHeader, PagePanel } from "../layout";
import { formatFieldFixListStatusForRow } from "../../utils/fieldFixListI18n";
import { FieldFixListDataGrid } from "../field-fix/FieldFixListDataGrid";
import { buildFieldFixListColumnFilterBundle } from "../field-fix/fieldFixListColumnFilterBundle";

export type GDFieldFixListView =
  | "gd-all"
  | "gd-pending"
  | "gd-released"
  | "gd-hold"
  | "gd-archived";

type TabItem = {
  id: string;
  label: string;
  count?: number;
  to: string;
  active: boolean;
  icon: LucideIcon;
};

/**
 * Figma 2089:98569 — GD Field Fix Management: title, tab row, search, table, pagination.
 */
export function GDFieldFixList({ viewType, onViewDetail, listQuery, fieldFixGetByIdScope }: FieldFixListChildProps) {
  const { t } = useTranslation();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { hasPermission } = useAuth();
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
          label: t("fieldFix.tabAllFieldFixes"),
          to: "/field-fixes",
          active: viewType === "gd-all",
          icon: FileText,
          permission: "FIELD_FIX",
        },
        {
          id: "pending",
          label: "Pending for GD",
          count: tabCounts?.gd_pending,
          to: "/approvals",
          active: viewType === "gd-pending",
          icon: CheckCircle2,
          permission: "FIELD_FIX",
        },
        {
          id: "released",
          label: t("fieldFix.tabReleasedInMarket"),
          count: tabCounts?.gd_released,
          to: "/released",
          active: viewType === "gd-released",
          icon: Send,
          permission: "RELEASED_FIELD_FIX",
        },
        {
          id: "hold",
          label: t("fieldFix.tabOnHold"),
          count: tabCounts?.hold,
          to: "/hold",
          active: viewType === "gd-hold",
          icon: PauseCircle,
          permission: "ON_HOLD_FIELD_FIX",
        },
        {
          id: "archived",
          label: t("fieldFix.tabArchived"),
          count: tabCounts?.archived,
          to: "/archived",
          active: viewType === "gd-archived",
          icon: Archive,
          permission: "ARCHIVED_FIELD_FIX",
        },
      ]
        .filter((tab) => hasPermission(tab.permission, "read_only"))
        .map(({ permission: _permission, ...tab }) => tab),
    [tabCounts, hasPermission, viewType, t],
  );

  const getStatusBadgeVariant = (
    status: string,
  ): "draft" | "pending" | "released" | "returned" | "onHold" | "default" => {
    switch (status) {
      case "released":
      case "pending_gd":
        return "released";
      case "hold":
        return "onHold";
      default:
        return "default";
    }
  };

  const getStatusLabel = (ff: FieldFix) => formatFieldFixListStatusForRow(ff, t);

  const listGridLayout = viewType === "gd-released" || viewType === "gd-hold" ? "wide" : "compact";

  return (
    <div className="manage-users-container">
      <PagePanel className="user-management-wrapper">
        <PageHeader
          className="field-fix-list-page-header mb-5 px-0"
          headerRowClassName="field-fix-list-title-row w-full"
          titleClassName="field-fix-page-title flex flex-wrap items-baseline gap-x-2 gap-y-1"
          title={
            <>
              <span>{t("fieldFix.listGdManagementTitle")}</span>
              <span className="field-fix-title-count">
                {total === 1
                  ? t("fieldFix.listCountOne", { count: total })
                  : t("fieldFix.listCountMany", { count: total })}
              </span>
            </>
          }
        />

        <div className="user-management-tabs field-fix-status-tabs">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <Link key={tab.id} to={tab.to} className={`tab-button ${tab.active ? "active" : ""}`}>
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
              placeholder={t("fieldFix.searchNameCftWsc")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
          </div>
          <div className="controls-right">
            <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
              <PopoverTrigger asChild>
                <button type="button" className="field-fix-icon-button" aria-label={t("fieldFix.listFilterAria")}>
                  <Filter className="h-4 w-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[220px] rounded-[14px] border border-[#EAECF0] p-3">
                <div className="text-[12px] font-semibold text-[#344054]">Filters</div>
                <div className="mt-1 text-[12px] text-[#667085]">
                  Use column filter icons in the table headers, or search above.
                </div>
              </PopoverContent>
            </Popover>
            <button type="button" className="clear-button" onClick={clearAllFilters}>
              {t("dashboard.clear")}
            </button>
            <button type="button" className="field-fix-export-button" onClick={exportCsv}>
              <FileDown className="h-4 w-4 shrink-0" />
              {t("fieldFix.listExport")}
            </button>
          </div>
        </div>

        <FieldFixListDataGrid
          layout={listGridLayout}
          paginatedList={items}
          fieldFixGetByIdScope={fieldFixGetByIdScope}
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
