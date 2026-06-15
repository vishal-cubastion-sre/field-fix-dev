import { useMemo } from "react";
import type { Country, Region } from "../../../lib/api";
import {
  ColumnFilterHeaderLabel,
  ColumnFilterPopover,
} from "../common/ColumnFilterPopover";
import {
  RadioColumnFilter,
  SelectColumnFilter,
  TextColumnFilter,
} from "../common/columnFilterInputs";

export interface UniversalSearchBoxFilters {
  status?: string;
  type?: string;
  region_id?: string;
  country_id?: string;
  vehicle_model_id?: string;
  release_date_from?: string;
  end_date_to?: string;
  cft_number?: string;
  wsc_code?: string;
}

const TYPE_OPTIONS = [
  { value: "", label: "All" },
  { value: "Service", label: "Service" },
  { value: "Recall", label: "Recall" },
  { value: "Fix Before Registration", label: "Fix Before Registration" },
];

const STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "draft", label: "Draft" },
  {
    value:
      "pending_fa_staff,pending_pst_l4,pending_qm_l4,pending_qm_l3,pending_cshq,pending_cs_approval,pending_rc,pending_gd",
    label: "In Progress",
  },
  { value: "released", label: "Released" },
  { value: "archived", label: "Archived" },
  { value: "hold", label: "On Hold" },
  { value: "returned,returned_to_creator", label: "Returned" },
];

const VIN_STATUS_OPTIONS = [
  { value: "", label: "All" },
  { value: "completed", label: "Completed" },
  { value: "in_progress", label: "In Progress" },
  { value: "not_applicable", label: "Not Applicable" },
];

export interface UniversalSearchColumnFilterProps {
  columnId: string;
  title: string;
  draft: UniversalSearchBoxFilters;
  applied: UniversalSearchBoxFilters;
  patchDraft: (patch: Partial<UniversalSearchBoxFilters>) => void;
  onApply: () => void;
  openFilterColumn: string | null;
  onOpen: (columnId: string) => void;
  onOpenChange: (columnId: string | null) => void;
  regions?: Region[];
  countries?: Country[];
  headerClassName?: string;
}

function isFilterActive(
  applied: UniversalSearchBoxFilters,
  key: keyof UniversalSearchBoxFilters,
): boolean {
  const v = applied[key];
  return v != null && String(v).trim() !== "";
}

export function UniversalSearchColumnFilterHeader({
  columnId,
  title,
  draft,
  applied,
  patchDraft,
  onApply,
  openFilterColumn,
  onOpen,
  onOpenChange,
  regions = [],
  countries = [],
  headerClassName,
}: UniversalSearchColumnFilterProps) {
  const regionOptions = useMemo(
    () => regions.map((r) => ({ value: r.id, label: r.name || r.id })),
    [regions],
  );
  const countryOptions = useMemo(
    () => countries.map((c) => ({ value: c.id, label: c.name || c.id })),
    [countries],
  );

  let body: React.ReactNode = null;
  let activeKey: keyof UniversalSearchBoxFilters = "type";

  switch (columnId) {
    case "type":
      activeKey = "type";
      body = (
        <RadioColumnFilter
          name="us-type"
          value={draft.type || ""}
          options={TYPE_OPTIONS}
          onChange={(v) => patchDraft({ type: v || undefined })}
        />
      );
      break;
    case "cft":
      activeKey = "cft_number";
      body = (
        <TextColumnFilter
          value={draft.cft_number || ""}
          onChange={(v) => patchDraft({ cft_number: v || undefined })}
        />
      );
      break;
    case "wsc":
      activeKey = "wsc_code";
      body = (
        <TextColumnFilter
          value={draft.wsc_code || ""}
          onChange={(v) => patchDraft({ wsc_code: v || undefined })}
        />
      );
      break;
    case "country":
      activeKey = "country_id";
      body = (
        <SelectColumnFilter
          value={draft.country_id || ""}
          onChange={(v) => patchDraft({ country_id: v || undefined })}
          options={countryOptions}
        />
      );
      break;
    case "region":
      activeKey = "region_id";
      body = (
        <SelectColumnFilter
          value={draft.region_id || ""}
          onChange={(v) => patchDraft({ region_id: v || undefined, country_id: undefined })}
          options={regionOptions}
        />
      );
      break;
    case "releaseDate":
      activeKey = "release_date_from";
      body = (
        <TextColumnFilter
          value={draft.release_date_from || ""}
          onChange={(v) => patchDraft({ release_date_from: v || undefined })}
          placeholder="YYYY-MM-DD"
        />
      );
      break;
    case "status":
      activeKey = "status";
      body = (
        <SelectColumnFilter
          value={draft.status || ""}
          onChange={(v) => patchDraft({ status: v || undefined })}
          options={STATUS_OPTIONS}
        />
      );
      break;
    case "vinStatus":
      activeKey = "status";
      body = (
        <SelectColumnFilter
          value={draft.status || ""}
          onChange={(v) => patchDraft({ status: v || undefined })}
          options={VIN_STATUS_OPTIONS}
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
          isActive={isFilterActive(applied, activeKey)}
        >
          {body}
        </ColumnFilterPopover>
      }
    />
  );
}
