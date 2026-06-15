import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ColumnFilterHeaderLabel,
  ColumnFilterPopover,
} from "../common/ColumnFilterPopover";
import {
  DateRangeColumnFilter,
  MinMaxColumnFilter,
  MultiSelectColumnFilter,
  RadioColumnFilter,
  SelectColumnFilter,
  TextColumnFilter,
} from "../common/columnFilterInputs";
import type { FieldFixColumnFilters, FieldFixColumnFilterLovs } from "../../../lib/fieldFixColumnFilters";

const STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "returned_to_creator", label: "Returned" },
  { value: "pending_fa_staff", label: "Pending FA Staff" },
  { value: "pending_pst_l4", label: "Pending PST L4" },
  { value: "pending_qm_l4", label: "Pending QM L4" },
  { value: "pending_qm_l3", label: "Pending QM L3" },
  { value: "pending_cshq", label: "Pending CSHQ" },
  { value: "pending_cs_approval", label: "Pending CS Approval" },
  { value: "pending_rc", label: "Pending RC" },
  { value: "pending_gd", label: "Pending GD" },
  { value: "released", label: "Released" },
  { value: "hold", label: "On Hold" },
  { value: "archived", label: "Archived" },
];

export interface FieldFixListColumnFilterProps {
  columnId: string;
  title: string;
  openFilterColumn: string | null;
  onOpenChange: (columnId: string | null) => void;
  onOpen: (columnId: string) => void;
  draft: FieldFixColumnFilters;
  applied: FieldFixColumnFilters;
  patchDraft: (patch: Partial<FieldFixColumnFilters>) => void;
  onApply: () => void;
  onClearColumnFilter: (columnId: string) => void;
  isActive: (key: keyof FieldFixColumnFilters) => boolean;
  lovs: FieldFixColumnFilterLovs;
  countrySearch: string;
  setCountrySearch: (v: string) => void;
  regionSearch: string;
  setRegionSearch: (v: string) => void;
  modelSearch: string;
  setModelSearch: (v: string) => void;
  headerClassName?: string;
}

function FilterPopover({
  columnId,
  title,
  openFilterColumn,
  onOpenChange,
  onOpen,
  onApply,
  onClearColumnFilter,
  isActive,
  activeKey,
  activeOverride,
  children,
}: {
  columnId: string;
  title: string;
  openFilterColumn: string | null;
  onOpenChange: (columnId: string | null) => void;
  onOpen: (columnId: string) => void;
  onApply: () => void;
  onClearColumnFilter: (columnId: string) => void;
  isActive: (key: keyof FieldFixColumnFilters) => boolean;
  activeKey: keyof FieldFixColumnFilters;
  activeOverride?: boolean;
  children: React.ReactNode;
}) {
  return (
    <ColumnFilterPopover
      columnId={columnId}
      title={title}
      open={openFilterColumn === columnId}
      onOpenChange={(open) => {
        if (open) onOpen(columnId);
        else onOpenChange(null);
      }}
      onApply={onApply}
      onClear={() => onClearColumnFilter(columnId)}
      isActive={activeOverride ?? isActive(activeKey)}
      contentClassName={
        columnId === "country" || columnId === "region" ? "w-[300px]" : undefined
      }
    >
      {children}
    </ColumnFilterPopover>
  );
}

export function FieldFixListColumnFilterHeader({
  columnId,
  title,
  openFilterColumn,
  onOpenChange,
  onOpen,
  draft,
  patchDraft,
  onApply,
  onClearColumnFilter,
  isActive,
  lovs,
  countrySearch,
  setCountrySearch,
  regionSearch,
  setRegionSearch,
  modelSearch,
  setModelSearch,
  headerClassName,
}: FieldFixListColumnFilterProps) {
  const { t } = useTranslation();

  const regionOptions = useMemo(
    () => lovs.regions.map((r) => ({ id: r.id, label: r.name || r.id })),
    [lovs.regions],
  );

  const countryOptions = useMemo(
    () => lovs.countries.map((c) => ({ id: c.id, label: c.name || c.id })),
    [lovs.countries],
  );

  const modelOptions = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    const all = lovs.vehicleModels.map((m) => ({
      value: m.id,
      label: m.name || m.id,
    }));
    if (!q) return all;
    return all.filter((m) => m.label.toLowerCase().includes(q));
  }, [lovs.vehicleModels, modelSearch]);

  const common = {
    columnId,
    title,
    openFilterColumn,
    onOpenChange,
    onOpen,
    onApply,
    onClearColumnFilter,
    isActive,
  };

  let filterBody: React.ReactNode = null;
  let activeKey: keyof FieldFixColumnFilters = "wscCode";

  switch (columnId) {
    case "wsc":
      activeKey = "wscCode";
      filterBody = (
        <TextColumnFilter
          value={draft.wscCode}
          onChange={(v) => patchDraft({ wscCode: v })}
          placeholder={t("fieldFix.columnFilterSearchPlaceholder")}
        />
      );
      break;
    case "cft":
    case "qm":
      activeKey = "cftNumber";
      filterBody = (
        <TextColumnFilter
          value={draft.cftNumber}
          onChange={(v) => patchDraft({ cftNumber: v })}
          placeholder={t("fieldFix.columnFilterSearchPlaceholder")}
        />
      );
      break;
    case "type":
      activeKey = "campaignType";
      filterBody = (
        <RadioColumnFilter
          name={`ff-type-${columnId}`}
          value={draft.campaignType || ""}
          options={[
            { value: "", label: t("fieldFix.columnFilterAll") },
            { value: "Service", label: "Service" },
            { value: "Recall", label: "Recall" },
          ]}
          onChange={(v) => patchDraft({ campaignType: v })}
        />
      );
      break;
    case "country":
      activeKey = "countryIds";
      filterBody = (
        <MultiSelectColumnFilter
          selectedIds={draft.countryIds}
          onChange={(ids) => patchDraft({ countryIds: ids })}
          options={countryOptions}
          searchValue={countrySearch}
          onSearchChange={setCountrySearch}
          searchPlaceholder={t("fieldFix.columnFilterSearchPlaceholder")}
        />
      );
      break;
    case "region":
      activeKey = "regionIds";
      filterBody = (
        <MultiSelectColumnFilter
          selectedIds={draft.regionIds}
          onChange={(ids) => patchDraft({ regionIds: ids })}
          options={regionOptions}
          searchValue={regionSearch}
          onSearchChange={setRegionSearch}
          searchPlaceholder={t("fieldFix.columnFilterSearchPlaceholder")}
        />
      );
      break;
    case "model":
      activeKey = "vehicleModelId";
      filterBody = (
        <div className="space-y-2">
          <TextColumnFilter
            value={modelSearch}
            onChange={setModelSearch}
            placeholder={t("fieldFix.columnFilterSearchPlaceholder")}
          />
          <SelectColumnFilter
            value={draft.vehicleModelId}
            onChange={(v) => patchDraft({ vehicleModelId: v })}
            options={modelOptions}
            placeholder={t("fieldFix.columnFilterSelectPlaceholder")}
          />
        </div>
      );
      break;
    case "status":
      activeKey = "status";
      filterBody = (
        <SelectColumnFilter
          value={draft.status}
          onChange={(v) => patchDraft({ status: v })}
          options={STATUS_OPTIONS}
          placeholder={t("fieldFix.columnFilterSelectPlaceholder")}
        />
      );
      break;
    case "releaseDate":
      activeKey = "releaseDateFrom";
      filterBody = (
        <DateRangeColumnFilter
          from={draft.releaseDateFrom}
          to={draft.releaseDateTo}
          onFromChange={(v) => patchDraft({ releaseDateFrom: v })}
          onToChange={(v) => patchDraft({ releaseDateTo: v })}
        />
      );
      return (
        <ColumnFilterHeaderLabel
          label={title}
          className={headerClassName}
          filter={
            <FilterPopover
              {...common}
              activeKey={activeKey}
              activeOverride={isActive("releaseDateFrom") || isActive("releaseDateTo")}
            >
              {filterBody}
            </FilterPopover>
          }
        />
      );
    case "vinCompletion":
      activeKey = "completionMin";
      filterBody = (
        <MinMaxColumnFilter
          min={draft.completionMin}
          max={draft.completionMax}
          onMinChange={(v) => patchDraft({ completionMin: v })}
          onMaxChange={(v) => patchDraft({ completionMax: v })}
          minPlaceholder="Min %"
          maxPlaceholder="Max %"
        />
      );
      return (
        <ColumnFilterHeaderLabel
          label={title}
          className={headerClassName}
          filter={
            <FilterPopover
              {...common}
              activeKey={activeKey}
              activeOverride={isActive("completionMin") || isActive("completionMax")}
            >
              {filterBody}
            </FilterPopover>
          }
        />
      );
    default:
      return <span className={headerClassName}>{title}</span>;
  }

  return (
    <ColumnFilterHeaderLabel
      label={title}
      className={headerClassName}
      filter={
        <FilterPopover {...common} activeKey={activeKey}>
          {filterBody}
        </FilterPopover>
      }
    />
  );
}
