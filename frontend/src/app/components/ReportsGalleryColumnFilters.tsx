import { useMemo } from "react";
import type { Country, Region, VehicleModel } from "../../lib/api";
import type { ReportsGalleryFilters } from "../../hooks/useReportsGalleryQuery";
import {
  ColumnFilterHeaderLabel,
  ColumnFilterPopover,
} from "./common/ColumnFilterPopover";
import {
  DateRangeColumnFilter,
  RadioColumnFilter,
  SelectColumnFilter,
  TextColumnFilter,
} from "./common/columnFilterInputs";

const FIELD_FIX_TYPE_OPTIONS = [
  { value: "", label: "All" },
  { value: "Service", label: "Service" },
  { value: "Recall", label: "Recall" },
  { value: "Fix Before Registration", label: "Fix Before Registration" },
];

const COMPLETION_STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "In Progress", label: "In Progress" },
  { value: "Completed", label: "Completed" },
  { value: "On Hold", label: "On Hold" },
];

export interface ReportsGalleryColumnFilterProps {
  columnId: string;
  title: string;
  draft: ReportsGalleryFilters;
  applied: ReportsGalleryFilters;
  patchDraft: (patch: Partial<ReportsGalleryFilters>) => void;
  onApply: () => void;
  openFilterColumn: string | null;
  onOpen: (columnId: string) => void;
  onOpenChange: (columnId: string | null) => void;
  regions: Region[];
  countries: Country[];
  vehicleModels: VehicleModel[];
  fieldFixPicklist: Array<{ id: string; name: string }>;
  cftNumbers: string[];
  headerClassName?: string;
}

function isActive(applied: ReportsGalleryFilters, key: keyof ReportsGalleryFilters): boolean {
  const v = applied[key];
  return v != null && String(v).trim() !== "";
}

export function ReportsGalleryColumnFilterHeader({
  columnId,
  title,
  draft,
  applied,
  patchDraft,
  onApply,
  openFilterColumn,
  onOpen,
  onOpenChange,
  regions,
  countries,
  vehicleModels,
  fieldFixPicklist,
  cftNumbers,
  headerClassName,
}: ReportsGalleryColumnFilterProps) {
  const regionOptions = useMemo(
    () => regions.map((r) => ({ value: r.id, label: r.name || r.id })),
    [regions],
  );
  const countryOptions = useMemo(
    () => countries.map((c) => ({ value: c.id, label: c.name || c.id })),
    [countries],
  );
  const modelOptions = useMemo(
    () => vehicleModels.map((m) => ({ value: m.id, label: m.name || m.id })),
    [vehicleModels],
  );
  const fieldFixOptions = useMemo(
    () => fieldFixPicklist.map((f) => ({ value: f.id, label: f.name })),
    [fieldFixPicklist],
  );
  const cftOptions = useMemo(
    () => cftNumbers.map((c) => ({ value: c, label: c })),
    [cftNumbers],
  );
  let body: React.ReactNode = null;
  let activeKey: keyof ReportsGalleryFilters = "fieldFixType";
  let activeOverride: boolean | undefined;

  switch (columnId) {
    case "fieldFixType":
      activeKey = "fieldFixType";
      body = (
        <RadioColumnFilter
          name="rg-type"
          value={draft.fieldFixType}
          options={FIELD_FIX_TYPE_OPTIONS}
          onChange={(v) => patchDraft({ fieldFixType: v })}
        />
      );
      break;
    case "cftNumber":
      activeKey = "cftNumber";
      body = (
        <SelectColumnFilter
          value={draft.cftNumber}
          onChange={(v) => patchDraft({ cftNumber: v })}
          options={cftOptions}
        />
      );
      break;
    case "wscCode":
      activeKey = "wscCode";
      body = (
        <TextColumnFilter
          value={draft.wscCode}
          onChange={(v) => patchDraft({ wscCode: v })}
        />
      );
      break;
    case "country":
      activeKey = "countryId";
      body = (
        <SelectColumnFilter
          value={draft.countryId}
          onChange={(v) => patchDraft({ countryId: v })}
          options={countryOptions}
        />
      );
      break;
    case "region":
      activeKey = "regionId";
      body = (
        <SelectColumnFilter
          value={draft.regionId}
          onChange={(v) => patchDraft({ regionId: v, countryId: "" })}
          options={regionOptions}
        />
      );
      break;
    case "fieldFixName":
      activeKey = "fieldFixId";
      body = (
        <SelectColumnFilter
          value={draft.fieldFixId}
          onChange={(v) => patchDraft({ fieldFixId: v })}
          options={fieldFixOptions}
        />
      );
      break;
    case "model":
      activeKey = "vehicleModelId";
      body = (
        <SelectColumnFilter
          value={draft.vehicleModelId}
          onChange={(v) => patchDraft({ vehicleModelId: v })}
          options={modelOptions}
        />
      );
      break;
    case "completion":
      activeKey = "completionStatus";
      body = (
        <SelectColumnFilter
          value={draft.completionStatus}
          onChange={(v) => patchDraft({ completionStatus: v })}
          options={COMPLETION_STATUS_OPTIONS}
        />
      );
      break;
    case "dateRange":
      activeKey = "dateFrom";
      activeOverride = isActive(applied, "dateFrom") || isActive(applied, "dateTo");
      body = (
        <DateRangeColumnFilter
          from={draft.dateFrom}
          to={draft.dateTo}
          onFromChange={(v) => patchDraft({ dateFrom: v })}
          onToChange={(v) => patchDraft({ dateTo: v })}
        />
      );
      break;
    default:
      return <span className={headerClassName}>{title}</span>;
  }

  return (
    <ColumnFilterHeaderLabel
      label={title}
      className={headerClassName}
      filter={
        <ColumnFilterPopover
          columnId={columnId}
          title={title}
          open={openFilterColumn === columnId}
          onOpenChange={(open) => {
            if (open) onOpen(columnId);
            else onOpenChange(null);
          }}
          onApply={onApply}
          isActive={activeOverride ?? isActive(applied, activeKey)}
        >
          {body}
        </ColumnFilterPopover>
      }
    />
  );
}

const FIELD_FIX_COLUMN_MAP: Record<string, string> = {
  "Field Fix Name": "fieldFixName",
  "Field Fix Type": "fieldFixType",
  "Release Date (QM)": "dateRange",
  "Release Date (CS)": "dateRange",
  "CFT No.": "cftNumber",
  "WSC Code": "wscCode",
  Countries: "country",
  Region: "region",
  "VIN Affected": "completion",
  "VIN Completed": "completion",
};

const VIN_COLUMN_MAP: Record<string, string> = {
  "Field Fix Name": "fieldFixName",
  "WSC Code": "wscCode",
  Region: "region",
  Country: "country",
  "VIN Status": "completion",
  "Completion Date": "dateRange",
};

export function reportsGalleryColumnFilterId(
  columnLabel: string,
  tab: "field-fix" | "vin-level",
): string | undefined {
  const map = tab === "field-fix" ? FIELD_FIX_COLUMN_MAP : VIN_COLUMN_MAP;
  return map[columnLabel];
}
