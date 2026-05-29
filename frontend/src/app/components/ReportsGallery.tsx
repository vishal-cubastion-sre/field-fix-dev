import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
    Check,
    ChevronDown,
    ChevronUp,
    Download,
    Filter as FilterIcon,
    FileText,
    FileSpreadsheet,
    FileType2,
    GripVertical,
    Loader2,
    RotateCcw,
    X,
    Columns3,
} from "lucide-react";

import DropdownSelect, {
    MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
    MAPPING_DROPDOWN_CONTENT_CLASS,
} from "../../components/common/DropdownSelect";
import { Button } from "./ui/button";
import { linkActiveBlueTextClass, tagPalette, tagWscChipClassCompact } from "./tagPalette";
import { Input } from "./ui/input";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "./ui/dialog";
import { RadioGroup, RadioGroupItem } from "./ui/radio-group";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "./ui/table";
import { cn } from "./ui/utils";
import { PageContainer, PageContent, PagePanel } from "./layout";
import Pagination from "../../components/common/Pagination";
import { api } from "../../lib/api";
import type {
    Country,
    FieldFixSearchRow,
    Region,
    VehicleModel,
    VinSearchRow,
} from "../../lib/api";
import {
    filtersToApiParams,
    REPORTS_GALLERY_EXPORT_MAX_ROWS,
    useReportsGalleryQuery,
    type ReportsGalleryFilters,
} from "../../hooks/useReportsGalleryQuery";
import { UniversalSearchReleaseSheet } from "./universalSearch/UniversalSearchReleaseSheet";
import {
    formatLocationList,
    parseWscTokens,
    type DrilldownPanelKey,
} from "./field-fix/releaseDrilldown";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

type TabKey = "field-fix" | "vin-level";

// -----------------------------------------------------------------------------
// Row types — derived from real backend data (DBFieldFix + field_fix_vins rows)
// -----------------------------------------------------------------------------

interface FieldFixReportRow {
    id: string;
    fieldFixId: string;
    fieldFixName: string;
    fieldFixType: string;
    releaseDateQm: string;
    releaseDateCs: string;
    cftNo: string;
    wscCodes: string[];
    countryName: string;
    region: string;
    regionId: string | null;
    countryId: string | null;
    vehicleModelId: string | null;
    status: string;
    targetEndDate: string | null;
    vinAffected: number;
    vinCompleted: number;
}

interface VinLevelReportRow {
    id: string;
    vin: string;
    fieldFixId: string;
    fieldFixName: string;
    fieldFixType: string;
    wscCode: string;
    region: string;
    regionId: string | null;
    country: string;
    countryId: string | null;
    vehicleModelId: string | null;
    cftNumber: string | null;
    vinStatus: "In Progress" | "Completed" | "Not Applicable";
    rawStatus: string;
    completionDate: string | null;
    deviation: "On Track" | "Delayed";
    targetEndDate: string | null;
    partsOrderStatus: string;
}

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const PAGE_SIZE = 10;

const FIELD_FIX_TYPE_OPTIONS = ["Service", "Recall", "Fix Before Registration"] as const;

// Completion Status options displayed in dropdown; maps to backend status values.
const COMPLETION_STATUS_OPTIONS: Array<{ label: string; matches: (s: string) => boolean }> = [
    {
        label: "In Progress",
        matches: (s) => /pending|draft|returned|in_progress/i.test(s),
    },
    { label: "Completed", matches: (s) => /released|completed|archived/i.test(s) },
    { label: "On Hold", matches: (s) => /hold/i.test(s) },
];

const FIELD_FIX_ALL_COLUMNS = [
    "Field Fix Name",
    "Field Fix Type",
    "Release Date (QM)",
    "Release Date (CS)",
    "CFT No.",
    "WSC Code",
    "Countries",
    "Region",
    "VIN Affected",
    "VIN Completed",
];

const VIN_LEVEL_ALL_COLUMNS = [
    "VIN Number",
    "Field Fix Name",
    "WSC Code",
    "Region",
    "Country",
    "VIN Status",
    "Completion Date",
    "Deviation",
    "Parts Order Status",
];

// -----------------------------------------------------------------------------
// Filter state
// -----------------------------------------------------------------------------

type FilterState = ReportsGalleryFilters;

const EMPTY_FILTERS: FilterState = {
    regionId: "",
    countryId: "",
    fieldFixType: "",
    vehicleModelId: "",
    completionStatus: "",
    fieldFixId: "",
    cftNumber: "",
    wscCode: "",
    dateFrom: "",
    dateTo: "",
};

/** Export-column visibility → which filter rows to show (aligned to report column semantics). */
type ReportFilterSlotVis = {
    region: boolean;
    country: boolean;
    fieldFixType: boolean;
    model: boolean;
    completion: boolean;
    dateRange: boolean;
    fieldFixName: boolean;
    cftNumber: boolean;
    wscCode: boolean;
};

function fieldFixFilterSlots(visibleCols: readonly string[]): ReportFilterSlotVis {
    const s = new Set(visibleCols);
    return {
        region: s.has("Region"),
        country: s.has("Countries"),
        fieldFixType: s.has("Field Fix Type"),
        model: s.has("Field Fix Name") || s.has("Field Fix Type"),
        completion: s.has("VIN Completed") || s.has("VIN Affected"),
        dateRange: s.has("Release Date (QM)") || s.has("Release Date (CS)"),
        fieldFixName: s.has("Field Fix Name"),
        cftNumber: true,
        wscCode: true,
    };
}

function vinFilterSlots(visibleCols: readonly string[]): ReportFilterSlotVis {
    const s = new Set(visibleCols);
    return {
        region: s.has("Region"),
        country: s.has("Country"),
        fieldFixType: s.has("Field Fix Name"),
        model: s.has("Field Fix Name") || s.has("VIN Number"),
        completion: s.has("VIN Status"),
        dateRange: s.has("Completion Date"),
        fieldFixName: s.has("Field Fix Name"),
        cftNumber: s.has("Field Fix Name"),
        wscCode: s.has("WSC Code"),
    };
}

function filterClearsForFieldFixColumns(visibleCols: readonly string[]): Partial<FilterState> {
    const v = fieldFixFilterSlots(visibleCols);
    const patch: Partial<FilterState> = {};
    if (!v.region) {
        patch.regionId = "";
        patch.countryId = "";
    }
    if (!v.country) patch.countryId = "";
    if (!v.fieldFixType) patch.fieldFixType = "";
    if (!v.model) patch.vehicleModelId = "";
    if (!v.completion) patch.completionStatus = "";
    if (!v.dateRange) {
        patch.dateFrom = "";
        patch.dateTo = "";
    }
    if (!v.fieldFixName) patch.fieldFixId = "";
    return patch;
}

function filterClearsForVinColumns(visibleCols: readonly string[]): Partial<FilterState> {
    const v = vinFilterSlots(visibleCols);
    const patch: Partial<FilterState> = {};
    if (!v.region) {
        patch.regionId = "";
        patch.countryId = "";
    }
    if (!v.country) patch.countryId = "";
    if (!v.fieldFixType) patch.fieldFixType = "";
    if (!v.model) patch.vehicleModelId = "";
    if (!v.completion) patch.completionStatus = "";
    if (!v.dateRange) {
        patch.dateFrom = "";
        patch.dateTo = "";
    }
    if (!v.fieldFixName) patch.fieldFixId = "";
    if (!v.cftNumber) patch.cftNumber = "";
    if (!v.wscCode) patch.wscCode = "";
    return patch;
}

// -----------------------------------------------------------------------------
// Utilities
// -----------------------------------------------------------------------------

function formatDate(value?: string | null): string {
    if (!value) return "-";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value);
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
}

function splitCsv(s?: string | null): string[] {
    if (!s) return [];
    return String(s)
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
}

function searchRowToFieldFixReportRow(row: FieldFixSearchRow): FieldFixReportRow {
    const wscCodes =
        row.wsc_codes?.filter(Boolean) ||
        splitCsv(row.wsc_code);
    return {
        id: row.id,
        fieldFixId: row.id,
        fieldFixName: row.name || "",
        fieldFixType: row.campaign_type || "",
        releaseDateQm: row.qm_release_date || "",
        releaseDateCs: "",
        cftNo: row.cft_number || row.ff_qm_code_number || "",
        wscCodes,
        countryName: row.country_name || "",
        region: row.region_name || "",
        regionId: row.region_id ?? null,
        countryId: row.country_id ?? null,
        vehicleModelId: row.vehicle_model_id ?? null,
        status: row.status || "",
        targetEndDate: row.target_end_date,
        vinAffected: Number(row.total_vins) || 0,
        vinCompleted: Number(row.completed_vins) || 0,
    };
}

function vinSearchRowToVinLevelReportRow(row: VinSearchRow): VinLevelReportRow {
    const vinStatus = mapVinStatus(row.status ?? undefined);
    return {
        id: row.id,
        vin: row.vin || "",
        fieldFixId: row.field_fix_id,
        fieldFixName: row.field_fix_name || "",
        fieldFixType: row.campaign_type || "",
        wscCode: row.wsc_code || "",
        region: row.region_name || "",
        regionId: row.region_id ?? null,
        country: row.country_name || "",
        countryId: row.country_id ?? null,
        vehicleModelId: row.vehicle_model_id ?? null,
        cftNumber: row.cft_number ?? null,
        vinStatus,
        rawStatus: row.status || "",
        completionDate: row.completion_date,
        deviation: deriveDeviation(row.target_end_date, row.completion_date, row.status || ""),
        targetEndDate: row.target_end_date,
        partsOrderStatus: vinStatus === "Completed" ? "Delivered" : "Pending",
    };
}

function fieldFixReportRowToSearchRow(row: FieldFixReportRow): FieldFixSearchRow {
    return {
        id: row.fieldFixId,
        wsc_code: row.wscCodes[0] || null,
        name: row.fieldFixName,
        campaign_type: row.fieldFixType || null,
        status: row.status || null,
        qm_release_date: row.releaseDateQm || null,
        target_end_date: row.targetEndDate,
        mftbc_accounting_order: null,
        cft_number: row.cftNo || null,
        ff_qm_code_number: null,
        region_id: row.regionId,
        country_id: row.countryId,
        vehicle_model_id: row.vehicleModelId,
        total_vins: row.vinAffected,
        completed_vins: row.vinCompleted,
        region_name: row.region || null,
        country_name: row.countryName || null,
        vehicle_model_name: null,
        wsc_codes: row.wscCodes.length ? row.wscCodes : null,
        vins: null,
        part_numbers: null,
        vin_countries: null,
        vin_regions: null,
    };
}

function vinLevelReportRowToSearchRow(row: VinLevelReportRow): FieldFixSearchRow {
    const wscCodes = row.wscCode ? [row.wscCode] : [];
    return {
        id: row.fieldFixId,
        wsc_code: row.wscCode || null,
        name: row.fieldFixName,
        campaign_type: row.fieldFixType || null,
        status: row.rawStatus || null,
        qm_release_date: null,
        target_end_date: row.targetEndDate,
        mftbc_accounting_order: null,
        cft_number: row.cftNumber,
        ff_qm_code_number: null,
        region_name: row.region || null,
        country_name: row.country || null,
        vehicle_model_name: null,
        wsc_codes: wscCodes.length ? wscCodes : null,
        vins: row.vin ? [row.vin] : null,
        part_numbers: null,
        vin_countries: null,
        vin_regions: null,
    };
}

function mapVinStatus(raw?: string): VinLevelReportRow["vinStatus"] {
    const s = String(raw || "").toLowerCase();
    if (s === "completed") return "Completed";
    if (s === "not_applicable") return "Not Applicable";
    return "In Progress";
}

function deriveDeviation(
    targetEndDate: string | null | undefined,
    completionDate: string | null | undefined,
    status: string,
): "On Track" | "Delayed" {
    if (!targetEndDate) return "On Track";
    const target = new Date(targetEndDate);
    if (Number.isNaN(target.getTime())) return "On Track";
    const completion = completionDate ? new Date(completionDate) : null;
    const isCompleted = String(status).toLowerCase() === "completed";
    if (isCompleted && completion && !Number.isNaN(completion.getTime())) {
        return completion.getTime() > target.getTime() ? "Delayed" : "On Track";
    }
    return Date.now() > target.getTime() ? "Delayed" : "On Track";
}

function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
    const escape = (val: unknown) => {
        const s = val == null ? "" : String(val);
        if (/[",\r\n]/.test(s)) {
            return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
    };
    const lines = [headers.map(escape).join(",")];
    for (const row of rows) {
        lines.push(row.map(escape).join(","));
    }
    return lines.join("\r\n");
}

function triggerFileDownload(content: string, filename: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    triggerBlobDownload(blob, filename);
}

function triggerBlobDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// -----------------------------------------------------------------------------
// Reusable subcomponents
// -----------------------------------------------------------------------------

/** Match Universal Search filter dropdown triggers (defeats global button/select CSS). */
const FILTER_DROPDOWN_TRIGGER_CLASS =
    "!h-10 !rounded-[8px] !border-[#E4E7EC] !px-3 !text-[13px] !font-normal !text-[#344054] data-[placeholder]:!text-[#98A2B3]";

/** Keep menu aligned to the filter control — long labels truncate instead of stretching the panel. */
const FILTER_DROPDOWN_CONTENT_CLASS = cn(
    MAPPING_DROPDOWN_CONTENT_CLASS,
    "!w-[var(--radix-select-trigger-width)] !max-w-[var(--radix-select-trigger-width)]",
);

const FILTER_DROPDOWN_ITEM_CLASS =
    "!max-w-full !overflow-hidden !text-ellipsis !whitespace-nowrap !pr-8 [&_[data-slot=select-item-text]]:!block [&_[data-slot=select-item-text]]:!min-w-0 [&_[data-slot=select-item-text]]:!truncate";

const FILTER_DROPDOWN_COMMON_PROPS = {
    triggerClassName: FILTER_DROPDOWN_TRIGGER_CLASS,
    contentClassName: FILTER_DROPDOWN_CONTENT_CLASS,
    itemClassName: FILTER_DROPDOWN_ITEM_CLASS,
} as const;

/** Create Field Fix — CFT / WSC market style `DropdownSelect` trigger (see `MAPPING_DROPDOWN_TRIGGER_EXTRA` there). */
const CREATE_FF_DROPDOWN_TRIGGER_EXTRA =
    "!text-[#364153] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20 data-[placeholder]:!text-[#364153]";

function FilterField({
    label,
    children,
}: {
    label: string;
    children: React.ReactNode;
}) {
    return (
        <div className="space-y-1.5">
            <div className="text-[12px] font-medium text-[#344054]">{label}</div>
            {children}
        </div>
    );
}

const ALL_VALUE = "__all__";

interface Option {
    value: string;
    label: string;
}

function optionsWithAll(options: Option[], allLabel: string): Option[] {
    return [{ value: ALL_VALUE, label: allLabel }, ...options];
}

function selectToDropdownValue(value: string): string {
    return value === "" ? ALL_VALUE : value;
}

/** Same as Universal Search date inputs — one border per field (no nested wrapper). */
const REPORT_DATE_INPUT_CLASS =
    "h-10 w-full rounded-[8px] border-[#E4E7EC] text-[13px] text-[#344054]";

const reportTagBaseClass =
    "inline-flex items-center rounded-[6px] border-0 px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap";

function TypePill({ type }: { type: string }) {
    const isRecall = /recall/i.test(type);
    const isFbr = /fix before/i.test(type);
    return (
        <span
            className={cn(
                reportTagBaseClass,
                isRecall
                    ? "bg-[#D1FAE5] text-[#047857]"
                    : isFbr
                      ? "bg-[#E0E7FF] text-[#4338CA]"
                      : "bg-[#FEE2E2] text-[#B91C1C]",
            )}
        >
            {type || "—"}
        </span>
    );
}

function VinStatusPill({ status }: { status: VinLevelReportRow["vinStatus"] }) {
    const tone =
        status === "Completed"
            ? tagPalette.completed
            : status === "Not Applicable"
              ? tagPalette.campaignOther
              : tagPalette.inProgress;
    return (
        <span className={cn(reportTagBaseClass, tone)}>{status}</span>
    );
}

function StatusDot({
    label,
    tone,
}: {
    label: string;
    tone: "green" | "amber" | "red";
}) {
    const color =
        tone === "green" ? "bg-[#10B981]" : tone === "amber" ? "bg-[#F59E0B]" : "bg-[#EF4444]";
    return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#364153]">
            <span className={cn("h-2 w-2 rounded-full", color)} aria-hidden />
            {label}
        </span>
    );
}

function fieldFixExportValue(row: FieldFixReportRow, column: string): string | number {
    switch (column) {
        case "Field Fix Name":
            return row.fieldFixName;
        case "Field Fix Type":
            return row.fieldFixType;
        case "Release Date (QM)":
            return formatDate(row.releaseDateQm);
        case "Release Date (CS)":
            return formatDate(row.releaseDateCs);
        case "CFT No.":
            return row.cftNo || "";
        case "WSC Code":
            return row.wscCodes.join("; ");
        case "Countries":
            return row.countryName || "";
        case "Region":
            return row.region || "";
        case "VIN Affected":
            return row.vinAffected;
        case "VIN Completed":
            return row.vinCompleted;
        default:
            return "";
    }
}

function fieldFixTableCell(
    row: FieldFixReportRow,
    column: string,
    onOpenDrilldown: (panel: DrilldownPanelKey, row: FieldFixReportRow) => void,
): ReactNode {
    switch (column) {
        case "Field Fix Name":
            return row.fieldFixName;
        case "Field Fix Type":
            return <TypePill type={row.fieldFixType} />;
        case "Release Date (QM)":
            return formatDate(row.releaseDateQm);
        case "Release Date (CS)":
            return formatDate(row.releaseDateCs);
        case "CFT No.":
            return row.cftNo || "—";
        case "WSC Code":
            if (row.wscCodes.length === 0) {
                return <span className="text-[#9CA3AF]">—</span>;
            }
            return (
                <div className="flex max-w-[min(100%,320px)] flex-wrap gap-1">
                    {parseWscTokens(row.wscCodes.join(", ")).map((code) => (
                        <button
                            key={`${row.id}-${code}`}
                            type="button"
                            className={cn(
                                tagWscChipClassCompact,
                                "cursor-pointer text-left hover:!bg-[#D7DEE8] hover:!text-[#364153]",
                            )}
                            onClick={() => onOpenDrilldown("wsc", row)}
                        >
                            {code}
                        </button>
                    ))}
                </div>
            );
        case "Countries":
            if (!row.countryName?.trim()) {
                return <span className="text-[#9CA3AF]">—</span>;
            }
            return (
                <button
                    type="button"
                    className={cn(
                        "line-clamp-2 max-w-[min(100%,320px)] min-w-0 text-left hover:underline",
                        linkActiveBlueTextClass,
                    )}
                    onClick={() => onOpenDrilldown("country", row)}
                >
                    {formatLocationList(row.countryName, 2)}
                </button>
            );
        case "Region":
            if (!row.region?.trim()) {
                return <span className="text-[#9CA3AF]">—</span>;
            }
            return (
                <button
                    type="button"
                    className={cn(
                        "line-clamp-2 w-full min-w-0 max-w-[200px] text-left hover:underline",
                        linkActiveBlueTextClass,
                    )}
                    onClick={() => onOpenDrilldown("region", row)}
                >
                    {formatLocationList(row.region, 2)}
                </button>
            );
        case "VIN Affected":
            return (
                <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-[#2563EB] hover:underline"
                    onClick={() => onOpenDrilldown("vin", row)}
                >
                    {row.vinAffected.toLocaleString()} VINs
                </button>
            );
        case "VIN Completed":
            return row.vinCompleted.toLocaleString();
        default:
            return "—";
    }
}

function vinExportValue(row: VinLevelReportRow, column: string): string | number {
    switch (column) {
        case "VIN Number":
            return row.vin;
        case "Field Fix Name":
            return row.fieldFixName;
        case "WSC Code":
            return row.wscCode || "";
        case "Region":
            return row.region || "";
        case "Country":
            return row.country || "";
        case "VIN Status":
            return row.vinStatus;
        case "Completion Date":
            return formatDate(row.completionDate);
        case "Deviation":
            return row.deviation;
        case "Parts Order Status":
            return row.partsOrderStatus || "";
        default:
            return "";
    }
}

function vinTableCell(
    row: VinLevelReportRow,
    column: string,
    onOpenDrilldown: (panel: DrilldownPanelKey, row: VinLevelReportRow) => void,
): ReactNode {
    switch (column) {
        case "VIN Number":
            return (
                <span className="font-mono text-[13px] text-[#111827]">{row.vin}</span>
            );
        case "Field Fix Name":
            return row.fieldFixName;
        case "WSC Code":
            return row.wscCode ? (
                <button
                    type="button"
                    className={cn(
                        tagWscChipClassCompact,
                        "cursor-pointer hover:!bg-[#D7DEE8] hover:!text-[#364153]",
                    )}
                    onClick={() => onOpenDrilldown("wsc", row)}
                >
                    {row.wscCode}
                </button>
            ) : (
                <span className="text-[#9CA3AF]">—</span>
            );
        case "Region":
            return (
                <button
                    type="button"
                    className={cn(
                        "line-clamp-2 w-full min-w-0 max-w-[200px] text-left hover:underline",
                        linkActiveBlueTextClass,
                    )}
                    onClick={() => onOpenDrilldown("region", row)}
                >
                    {row.region || "—"}
                </button>
            );
        case "Country":
            return (
                <button
                    type="button"
                    className={cn(
                        "line-clamp-2 w-full min-w-0 max-w-[240px] text-left hover:underline",
                        linkActiveBlueTextClass,
                    )}
                    onClick={() => onOpenDrilldown("country", row)}
                >
                    {formatLocationList(row.country, 2)}
                </button>
            );
        case "VIN Status":
            return <VinStatusPill status={row.vinStatus} />;
        case "Completion Date":
            return formatDate(row.completionDate);
        case "Deviation":
            return (
                <StatusDot
                    label={row.deviation}
                    tone={row.deviation === "On Track" ? "green" : "amber"}
                />
            );
        case "Parts Order Status":
            return row.partsOrderStatus || "—";
        default:
            return "—";
    }
}

function ColumnVisibilityPopover({
    allColumns,
    visibleOrdered,
    onApply,
}: {
    allColumns: readonly string[];
    visibleOrdered: string[];
    onApply: (nextOrdered: string[]) => void;
}) {
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<Set<string>>(() => new Set(visibleOrdered));

    useEffect(() => {
        if (open) setDraft(new Set(visibleOrdered));
    }, [open, visibleOrdered]);

    const total = allColumns.length;
    const visibleCount = allColumns.filter((c) => draft.has(c)).length;

    const handleOpenChange = (next: boolean) => {
        setOpen(next);
        if (next) setDraft(new Set(visibleOrdered));
    };

    const toggleColumn = (col: string, checked: boolean) => {
        setDraft((prev) => {
            const next = new Set(prev);
            if (checked) {
                next.add(col);
            } else if (next.size <= 1) {
                return prev;
            } else {
                next.delete(col);
            }
            return next;
        });
    };

    const handleReset = () => setDraft(new Set(allColumns));

    const handleApply = () => {
        const ordered = allColumns.filter((c) => draft.has(c));
        onApply(ordered.length > 0 ? ordered : [allColumns[0]]);
        setOpen(false);
    };

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    className={cn(
                        MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
                        CREATE_FF_DROPDOWN_TRIGGER_EXTRA,
                    )}
                >
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                        <Columns3 className="h-4 w-4 shrink-0 text-[#475467]" />
                        <span className="truncate text-left text-[15px] font-medium text-[#344054]">
                            Columns&nbsp;&nbsp;|&nbsp;&nbsp;{visibleCount}/{total}
                        </span>
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#475467]" />
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                sideOffset={6}
                className={cn(
                    MAPPING_DROPDOWN_CONTENT_CLASS,
                    "z-[2100] w-[min(100vw-32px,420px)] border-0 p-0 shadow-[0_10px_24px_rgba(16,24,40,0.12)]",
                )}
            >
                <div className="flex items-center justify-between border-b border-[#EAECF0] px-3 py-2.5">
                    <span className="text-[14px] font-semibold text-[#101828]">
                        Column Visibility & Order
                    </span>
                    <button
                        type="button"
                        className="rounded-md p-1 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                        aria-label="Close"
                        onClick={() => setOpen(false)}
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
                <div className="max-h-[min(60vh,360px)] overflow-y-auto px-1 py-1">
                    {allColumns.map((col) => (
                        <div
                            key={col}
                            className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-[#F2F4F7]"
                        >
                            <GripVertical
                                className="h-3.5 w-3.5 shrink-0 self-center text-[#D0D5DD]"
                                aria-hidden
                            />
                            <label className="!mb-0 !flex min-w-0 flex-1 !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal">
                                <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                                    <input
                                        type="checkbox"
                                        checked={draft.has(col)}
                                        onChange={(e) => toggleColumn(col, e.target.checked)}
                                        className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                                    />
                                    <Check
                                        className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                                        strokeWidth={3}
                                        aria-hidden
                                    />
                                </div>
                                <span className="min-w-0 flex-1 text-sm leading-snug text-gray-700">
                                    {col}
                                </span>
                            </label>
                        </div>
                    ))}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-[#EAECF0] px-3 py-2.5">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-9 gap-1.5 px-2 text-[13px] font-medium text-[#667085] hover:text-[#344054]"
                        onClick={handleReset}
                    >
                        <RotateCcw className="h-4 w-4" />
                        Reset
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        onClick={handleApply}
                        className="h-10 min-w-[72px] rounded-[8px] !border !border-[#D80C0C] !bg-white !text-[#D80C0C] px-5 shadow-none hover:!bg-[#FEF2F2]"
                    >
                        Apply
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );
}

// -----------------------------------------------------------------------------
// Tabs (local implementation to avoid global button CSS conflicts)
// -----------------------------------------------------------------------------

function GalleryTabs({
    value,
    onChange,
}: {
    value: TabKey;
    onChange: (v: TabKey) => void;
}) {
    const tabs: Array<{ id: TabKey; label: string }> = [
        { id: "field-fix", label: "Field Fix Report" },
        { id: "vin-level", label: "VIN Level Report" },
    ];
    return (
        <div role="tablist" className="mb-5 flex items-center border-b-2 border-[#E5E7EB]">
            {tabs.map((t) => {
                const active = value === t.id;
                return (
                    <div
                        key={t.id}
                        role="tab"
                        aria-selected={active}
                        tabIndex={0}
                        onClick={() => onChange(t.id)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onChange(t.id);
                            }
                        }}
                        className={cn(
                            "-mb-0.5 cursor-pointer border-b-[3px] px-6 py-3 text-[14px] font-medium transition-colors",
                            active
                                ? "border-[#D80C0C] font-semibold text-[#D80C0C]"
                                : "border-transparent text-[#6B7280] hover:bg-[#F9FAFB] hover:text-[#1F2937]",
                        )}
                    >
                        {t.label}
                    </div>
                );
            })}
        </div>
    );
}

// -----------------------------------------------------------------------------
// Filter Bar
// -----------------------------------------------------------------------------

interface FilterBarProps {
    activeTab: TabKey;
    expanded: boolean;
    onToggle: () => void;
    filters: FilterState;
    onChange: (patch: Partial<FilterState>) => void;
    onApply: () => void;
    onClear: () => void;
    regions: Region[];
    countries: Country[];
    vehicleModels: VehicleModel[];
    fieldFixPicklist: Array<{ id: string; name: string }>;
    cftNumbers: string[];
    wscCodes: string[];
    tableColumns: readonly string[];
    visibleTableColumns: string[];
    onApplyVisibleColumns: (nextOrdered: string[]) => void;
}

function FilterBarSection({
    activeTab,
    expanded,
    onToggle,
    filters,
    onChange,
    onApply,
    onClear,
    regions,
    countries,
    vehicleModels,
    fieldFixPicklist,
    cftNumbers,
    wscCodes,
    tableColumns,
    visibleTableColumns,
    onApplyVisibleColumns,
}: FilterBarProps) {
    const regionOptions = useMemo<Option[]>(
        () => regions.map((r) => ({ value: r.id, label: r.name })),
        [regions],
    );
    const countryOptions = useMemo<Option[]>(
        () => countries.map((c) => ({ value: c.id, label: c.name })),
        [countries],
    );
    const vehicleModelOptions = useMemo<Option[]>(
        () =>
            vehicleModels.map((m) => ({
                value: m.id,
                label: m.model_code ? `${m.name} (${m.model_code})` : m.name,
            })),
        [vehicleModels],
    );
    const typeOptions = useMemo<Option[]>(
        () => FIELD_FIX_TYPE_OPTIONS.map((t) => ({ value: t, label: t })),
        [],
    );
    const statusOptions = useMemo<Option[]>(
        () => COMPLETION_STATUS_OPTIONS.map((s) => ({ value: s.label, label: s.label })),
        [],
    );
    const fieldFixOptions = useMemo<Option[]>(
        () =>
            fieldFixPicklist
                .slice()
                .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                .map((f) => ({ value: f.id, label: f.name || f.id })),
        [fieldFixPicklist],
    );
    const cftOptions = useMemo<Option[]>(
        () => cftNumbers.map((c) => ({ value: c, label: c })),
        [cftNumbers],
    );
    const wscOptions = useMemo<Option[]>(
        () => wscCodes.map((c) => ({ value: c, label: c })),
        [wscCodes],
    );

    const slotVis: ReportFilterSlotVis =
        activeTab === "field-fix"
            ? fieldFixFilterSlots(visibleTableColumns)
            : vinFilterSlots(visibleTableColumns);

    return (
        <div className="overflow-hidden rounded-[12px] border border-[#E4E7EC] bg-white">
            <div
                role="button"
                tabIndex={0}
                onClick={onToggle}
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onToggle();
                    }
                }}
                className="flex cursor-pointer select-none items-center justify-between px-4 py-3"
            >
                <span className="flex items-center gap-2 text-[13px] font-semibold text-[#344054]">
                    <FilterIcon className="h-4 w-4 text-slate-500" />
                    Filters
                </span>
                <span
                    className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] transition-colors",
                        expanded
                            ? "bg-[#FFF3F3] text-[#D80C0C]"
                            : "border border-[#E4E7EC] bg-white text-slate-500",
                    )}
                    aria-hidden
                >
                    {expanded ? (
                        <ChevronUp className="h-4 w-4" />
                    ) : (
                        <ChevronDown className="h-4 w-4" />
                    )}
                </span>
            </div>

            {expanded && (
                <div className="space-y-4 border-t border-slate-100 px-4 py-4">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                        {slotVis.region ? (
                            <FilterField label="Regional Office">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.regionId)}
                                    onValueChange={(v: string) =>
                                        onChange({
                                            regionId: v === ALL_VALUE ? "" : v,
                                            countryId: "",
                                        })
                                    }
                                    placeholder="Select Region"
                                    searchable
                                    searchPlaceholder="Search region…"
                                    options={optionsWithAll(regionOptions, "All Regions")}
                                />
                            </FilterField>
                        ) : null}
                        {slotVis.country ? (
                            <FilterField label="Country">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.countryId)}
                                    onValueChange={(v: string) =>
                                        onChange({ countryId: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select Country"
                                    searchable
                                    searchPlaceholder="Search country…"
                                    options={optionsWithAll(countryOptions, "All Countries")}
                                />
                            </FilterField>
                        ) : null}
                        {slotVis.fieldFixType ? (
                            <FilterField label="Field Fix Type">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.fieldFixType)}
                                    onValueChange={(v: string) =>
                                        onChange({ fieldFixType: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select FF Type"
                                    options={optionsWithAll(typeOptions, "All Types")}
                                />
                            </FilterField>
                        ) : null}
                        {slotVis.model ? (
                            <FilterField label="Model">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.vehicleModelId)}
                                    onValueChange={(v: string) =>
                                        onChange({ vehicleModelId: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select Model"
                                    searchable
                                    searchPlaceholder="Search model…"
                                    options={optionsWithAll(vehicleModelOptions, "All Models")}
                                />
                            </FilterField>
                        ) : null}

                        {slotVis.completion ? (
                            <FilterField label="Completion Status">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.completionStatus)}
                                    onValueChange={(v: string) =>
                                        onChange({ completionStatus: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select Completion Status"
                                    options={optionsWithAll(statusOptions, "All Statuses")}
                                />
                            </FilterField>
                        ) : null}
                        {slotVis.dateRange ? (
                            <FilterField label="From date">
                                <Input
                                    type="date"
                                    value={filters.dateFrom}
                                    onChange={(e) => onChange({ dateFrom: e.target.value })}
                                    className={REPORT_DATE_INPUT_CLASS}
                                />
                            </FilterField>
                        ) : null}
                        {slotVis.dateRange ? (
                            <FilterField label="To date">
                                <Input
                                    type="date"
                                    value={filters.dateTo}
                                    onChange={(e) => onChange({ dateTo: e.target.value })}
                                    className={REPORT_DATE_INPUT_CLASS}
                                />
                            </FilterField>
                        ) : null}
                        {slotVis.fieldFixName ? (
                            <FilterField label="Field Fix Name">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.fieldFixId)}
                                    onValueChange={(v: string) =>
                                        onChange({ fieldFixId: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select Field Fix Name"
                                    searchable
                                    searchPlaceholder="Search field fix…"
                                    pagination
                                    pageSize={50}
                                    options={optionsWithAll(fieldFixOptions, "All Field Fixes")}
                                />
                            </FilterField>
                        ) : null}

                        {activeTab === "field-fix" ? (
                            <FilterField label="Select Columns">
                                <ColumnVisibilityPopover
                                    allColumns={tableColumns}
                                    visibleOrdered={visibleTableColumns}
                                    onApply={onApplyVisibleColumns}
                                />
                            </FilterField>
                        ) : slotVis.cftNumber ? (
                            <FilterField label="CFT Number">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.cftNumber)}
                                    onValueChange={(v: string) =>
                                        onChange({ cftNumber: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select CFT Number"
                                    searchable
                                    searchPlaceholder="Search CFT…"
                                    options={optionsWithAll(cftOptions, "All CFT Numbers")}
                                />
                            </FilterField>
                        ) : null}

                        {activeTab === "vin-level" && slotVis.wscCode ? (
                            <FilterField label="WSC Code">
                                <DropdownSelect
                                    {...FILTER_DROPDOWN_COMMON_PROPS}
                                    value={selectToDropdownValue(filters.wscCode)}
                                    onValueChange={(v: string) =>
                                        onChange({ wscCode: v === ALL_VALUE ? "" : v })
                                    }
                                    placeholder="Select WSC Code"
                                    searchable
                                    searchPlaceholder="Search WSC…"
                                    options={optionsWithAll(wscOptions, "All WSC Codes")}
                                />
                            </FilterField>
                        ) : null}
                        {activeTab === "vin-level" ? (
                            <FilterField label="Select Columns">
                                <ColumnVisibilityPopover
                                    allColumns={tableColumns}
                                    visibleOrdered={visibleTableColumns}
                                    onApply={onApplyVisibleColumns}
                                />
                            </FilterField>
                        ) : null}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onClear}
                            className="h-10 min-w-[72px] border-[#E4E7EC] text-[#475467]"
                        >
                            Clear
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            onClick={onApply}
                            className="h-10 min-w-[72px] rounded-[8px] !border !border-[#D80C0C] !bg-white !text-[#D80C0C] px-5 shadow-none hover:!bg-[#FEF2F2]"
                        >
                            Filter
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}

// -----------------------------------------------------------------------------
// Download Report Modal
// -----------------------------------------------------------------------------

function DownloadReportModal({
    open,
    onOpenChange,
    allColumns,
    visibleColumns,
    onDownload,
    disabled,
    exporting = false,
}: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
    allColumns: string[];
    visibleColumns: string[];
    onDownload: (format: "csv" | "excel" | "pdf", columnScope: "visible" | "all") => void;
    disabled?: boolean;
    exporting?: boolean;
}) {
    const [columnScope, setColumnScope] = useState<"visible" | "all">("visible");
    const [format, setFormat] = useState<"csv" | "excel" | "pdf">("csv");

    const exportColumns = columnScope === "visible" ? visibleColumns : allColumns;

    const formats: Array<{
        id: "csv" | "excel" | "pdf";
        title: string;
        ext: string;
        Icon: typeof FileText;
    }> = [
        { id: "csv", title: "CSV", ext: ".csv file", Icon: FileText },
        { id: "excel", title: "Excel", ext: ".xlsx file", Icon: FileSpreadsheet },
        { id: "pdf", title: "PDF", ext: ".PDF file", Icon: FileType2 },
    ];

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className="max-w-[640px] gap-0 rounded-[10px] p-0 sm:max-w-[640px]"
                overlayClassName="bg-black/30"
            >
                <DialogHeader className="flex-row items-center justify-between border-b border-[#F3F4F6] px-6 py-4 sm:flex-row">
                    <DialogTitle className="text-[17px] font-semibold text-[#111827]">
                        Download Report
                    </DialogTitle>
                    <div
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenChange(false)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") onOpenChange(false);
                        }}
                        className="cursor-pointer rounded-md p-1 text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827]"
                        aria-label="Close"
                    >
                        <X className="h-4 w-4" />
                    </div>
                </DialogHeader>

                <div className="space-y-5 px-6 py-5">
                    <p className="text-[12px] text-[#6B7280]">
                        Export is limited to the first {REPORTS_GALLERY_EXPORT_MAX_ROWS.toLocaleString()}{" "}
                        rows matching your filters (not only the current page). If more rows match,
                        narrow your filters or run multiple exports.
                    </p>

                    <RadioGroup
                        value={columnScope}
                        onValueChange={(v: string) => setColumnScope(v as "visible" | "all")}
                        className="grid grid-cols-2 gap-3 rounded-[10px] bg-[#F9FAFB] p-3"
                    >
                        {[
                            { id: "visible", label: "Visible columns only" },
                            { id: "all", label: "All columns" },
                        ].map((opt) => (
                            <label
                                key={opt.id}
                                htmlFor={`scope-${opt.id}`}
                                className="grid cursor-pointer grid-cols-[auto_1fr] items-center gap-2.5 px-1"
                            >
                                <RadioGroupItem
                                    id={`scope-${opt.id}`}
                                    value={opt.id}
                                    className={cn(
                                        "border-[#D1D5DB] data-[state=checked]:border-[#D80C0C]",
                                        "data-[state=checked]:text-[#D80C0C]",
                                    )}
                                />
                                <span className="text-[13px] font-normal leading-normal text-[#364153]">
                                    {opt.label}
                                </span>
                            </label>
                        ))}
                    </RadioGroup>

                    <div className="space-y-2.5">
                        <div className="text-[13px] font-medium text-[#364153]">
                            Columns To Export ({exportColumns.length})
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {exportColumns.map((col) => (
                                <span
                                    key={col}
                                    className="inline-flex items-center rounded-[6px] border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-medium text-[#374151]"
                                >
                                    {col}
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-2.5">
                        <div className="text-[13px] font-medium text-[#364153]">Export Format</div>
                        <div className="grid grid-cols-3 gap-3">
                            {formats.map((f) => {
                                const active = format === f.id;
                                return (
                                    <div
                                        key={f.id}
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => setFormat(f.id)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                setFormat(f.id);
                                            }
                                        }}
                                        className={cn(
                                            "flex cursor-pointer items-center gap-3 rounded-[10px] border p-3 text-left transition-all",
                                            active
                                                ? "border-[#D80C0C] bg-[#FEF2F2] shadow-sm"
                                                : "border-[#E5E7EB] bg-white hover:border-[#D1D5DB]",
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                "flex h-9 w-9 items-center justify-center rounded-[8px]",
                                                active
                                                    ? "bg-white text-[#D80C0C]"
                                                    : "bg-[#F3F4F6] text-[#6B7280]",
                                            )}
                                        >
                                            <f.Icon className="h-4 w-4" />
                                        </span>
                                        <span className="flex flex-col">
                                            <span
                                                className={cn(
                                                    "text-[13px] font-semibold",
                                                    active ? "text-[#D80C0C]" : "text-[#111827]",
                                                )}
                                            >
                                                {f.title}
                                            </span>
                                            <span className="text-[11px] text-[#6B7280]">{f.ext}</span>
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-[#F3F4F6] px-6 py-4">
                    <Button
                        variant="outline"
                        className="h-9 rounded-[8px] !border-[#D1D5DB] !text-[#374151] px-5"
                        onClick={() => onOpenChange(false)}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="button"
                        disabled={disabled || exporting}
                        className="h-10 min-w-[100px] rounded-[8px] !border !border-[#D80C0C] !bg-white !text-[#D80C0C] px-5 shadow-none hover:!bg-[#FEF2F2] disabled:opacity-60"
                        onClick={() => onDownload(format, columnScope)}
                    >
                        {exporting ? (
                            <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin text-[#D80C0C]" />
                        ) : (
                            <Download className="mr-2 h-4 w-4 shrink-0 text-[#D80C0C]" />
                        )}
                        {exporting ? "Exporting…" : "Download"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

// -----------------------------------------------------------------------------
// Field Fix Table
// -----------------------------------------------------------------------------

function FieldFixReportTable({
    rows,
    loading,
    onOpenDrilldown,
}: {
    rows: FieldFixReportRow[];
    loading: boolean;
    onOpenDrilldown: (panel: DrilldownPanelKey, row: FieldFixReportRow) => void;
}) {
    const cols = FIELD_FIX_ALL_COLUMNS;
    return (
        <div className="min-w-0 max-w-full overflow-x-auto rounded-[10px] border border-[#E5E7EB] bg-white">
            <Table variant="data" withScrollContainer={false} className="min-w-[1280px]">
                <TableHeader>
                    <TableRow>
                        {cols.map((h, idx) => (
                            <TableHead
                                key={h}
                                className={cn(
                                    "py-3 text-[12px] font-semibold uppercase tracking-wider text-[#6A7282]",
                                    idx === cols.length - 1 && "pr-6 text-right",
                                )}
                            >
                                {h}
                            </TableHead>
                        ))}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {loading ? null : rows.length === 0 ? (
                        <TableRow>
                            <TableCell
                                colSpan={cols.length}
                                className="py-10 text-center text-[13px] text-[#6B7280]"
                            >
                                No field fixes match the selected filters.
                            </TableCell>
                        </TableRow>
                    ) : (
                        rows.map((row) => (
                            <TableRow key={row.id} className="align-top">
                                {cols.map((column) => (
                                    <TableCell
                                        key={column}
                                        className={cn(
                                            "py-4 text-[#374151]",
                                            column === "Field Fix Name" && "font-medium text-[#111827]",
                                            column === "VIN Completed" &&
                                                "pr-6 text-right font-medium text-[#111827]",
                                        )}
                                    >
                                        {fieldFixTableCell(row, column, onOpenDrilldown)}
                                    </TableCell>
                                ))}
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    );
}

function VinLevelReportTable({
    rows,
    loading,
    onOpenDrilldown,
}: {
    rows: VinLevelReportRow[];
    loading: boolean;
    onOpenDrilldown: (panel: DrilldownPanelKey, row: VinLevelReportRow) => void;
}) {
    const cols = VIN_LEVEL_ALL_COLUMNS;
    return (
        <div className="min-w-0 max-w-full overflow-x-auto rounded-[10px] border border-[#E5E7EB] bg-white">
            <Table variant="data" withScrollContainer={false} className="min-w-[1180px]">
                <TableHeader>
                    <TableRow>
                        {cols.map((h) => (
                            <TableHead
                                key={h}
                                className="py-3 text-[12px] font-semibold uppercase tracking-wider text-[#6A7282]"
                            >
                                {h}
                            </TableHead>
                        ))}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {loading ? null : rows.length === 0 ? (
                        <TableRow>
                            <TableCell
                                colSpan={cols.length}
                                className="py-10 text-center text-[13px] text-[#6B7280]"
                            >
                                No VINs match the selected filters.
                            </TableCell>
                        </TableRow>
                    ) : (
                        rows.map((r) => (
                            <TableRow key={r.id}>
                                {cols.map((column) => (
                                    <TableCell key={column} className="py-4 text-[#374151]">
                                        {vinTableCell(r, column, onOpenDrilldown)}
                                    </TableCell>
                                ))}
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    );
}

// -----------------------------------------------------------------------------
// Main Component
// -----------------------------------------------------------------------------

export function ReportsGallery() {
    const [activeTab, setActiveTab] = useState<TabKey>("field-fix");
    const [filtersExpanded, setFiltersExpanded] = useState(true);
    const [downloadOpen, setDownloadOpen] = useState(false);
    const [exporting, setExporting] = useState(false);
    const [fieldFixVisibleCols, setFieldFixVisibleCols] = useState<string[]>(() => [
        ...FIELD_FIX_ALL_COLUMNS,
    ]);
    const [vinVisibleCols, setVinVisibleCols] = useState<string[]>(() => [
        ...VIN_LEVEL_ALL_COLUMNS,
    ]);

    // Draft (editing) + applied (active) filter state so users click "Filter" to apply.
    const [draftFilters, setDraftFilters] = useState<FilterState>(EMPTY_FILTERS);
    const [appliedFilters, setAppliedFilters] = useState<FilterState>(EMPTY_FILTERS);

    const {
        fieldFixRows: fieldFixSearchRows,
        vinRows: vinSearchRows,
        total: totalRecords,
        page: currentPage,
        setPage: setCurrentPage,
        totalPages,
        endIndex,
        loading: loadingData,
        paging,
        error: loadError,
        fetchAllForExport,
    } = useReportsGalleryQuery({
        activeTab,
        appliedFilters,
        pageSize: PAGE_SIZE,
    });

    // LOVs
    const [regions, setRegions] = useState<Region[]>([]);
    const [countries, setCountries] = useState<Country[]>([]);
    const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);
    const [cftNumbers, setCftNumbers] = useState<string[]>([]);
    const [fieldFixPicklist, setFieldFixPicklist] = useState<Array<{ id: string; name: string }>>(
        [],
    );
    const [wscCodes, setWscCodes] = useState<string[]>([]);

    useEffect(() => {
        let cancelled = false;
        void api.search
            .fieldFixes({ page: 1, pageSize: 500 })
            .then((data) => {
                if (cancelled) return;
                const rows = data.results ?? [];
                setFieldFixPicklist(
                    rows.map((r) => ({ id: r.id, name: r.name || r.id })),
                );
                const wscSet = new Set<string>();
                for (const r of rows) {
                    for (const code of r.wsc_codes?.filter(Boolean) || []) wscSet.add(code);
                    for (const code of splitCsv(r.wsc_code)) wscSet.add(code);
                }
                setWscCodes(Array.from(wscSet).sort());
            })
            .catch(() => {
                if (!cancelled) {
                    setFieldFixPicklist([]);
                    setWscCodes([]);
                }
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        void api.master
            .getRegions()
            .then((r) => setRegions(Array.isArray(r) ? r : []))
            .catch(() => setRegions([]));
        void api.master
            .getVehicleModels()
            .then((m) => setVehicleModels(Array.isArray(m) ? m : []))
            .catch(() => setVehicleModels([]));
        void api.masterCft
            .getList()
            .then((list) => {
                const uniq = Array.from(
                    new Set((list || []).map((c) => c.cft_number).filter(Boolean)),
                );
                setCftNumbers(uniq);
            })
            .catch(() => setCftNumbers([]));
    }, []);

    // Dynamic countries — filter by selected region when picking filters.
    useEffect(() => {
        const regionId = draftFilters.regionId || undefined;
        void api.master
            .getCountries(regionId)
            .then((c) => setCountries(Array.isArray(c) ? c : []))
            .catch(() => setCountries([]));
    }, [draftFilters.regionId]);

    const displayedFieldFixRows = useMemo(
        () => fieldFixSearchRows.map(searchRowToFieldFixReportRow),
        [fieldFixSearchRows],
    );

    const displayedVinRows = useMemo(
        () => vinSearchRows.map(vinSearchRowToVinLevelReportRow),
        [vinSearchRows],
    );

    const displayedItems =
        activeTab === "field-fix" ? displayedFieldFixRows : displayedVinRows;

    const listHeading = useMemo(
        () => (activeTab === "field-fix" ? "Field Fix List" : "VIN List"),
        [activeTab],
    );

    const handleFilterChange = useCallback((patch: Partial<FilterState>) => {
        setDraftFilters((prev) => ({ ...prev, ...patch }));
    }, []);

    const handleApply = useCallback(() => {
        setAppliedFilters(draftFilters);
    }, [draftFilters]);

    const handleClear = useCallback(() => {
        setDraftFilters(EMPTY_FILTERS);
        setAppliedFilters(EMPTY_FILTERS);
    }, []);

    const [releaseSheet, setReleaseSheet] = useState<{
        panel: DrilldownPanelKey;
        row: FieldFixSearchRow;
    } | null>(null);

    const openFieldFixDrilldown = useCallback(
        (panel: DrilldownPanelKey, reportRow: FieldFixReportRow) => {
            setReleaseSheet({ panel, row: fieldFixReportRowToSearchRow(reportRow) });
        },
        [],
    );

    const openVinRowDrilldown = useCallback(
        (panel: DrilldownPanelKey, vinRow: VinLevelReportRow) => {
            setReleaseSheet({ panel, row: vinLevelReportRowToSearchRow(vinRow) });
        },
        [],
    );

    const allColumns = activeTab === "field-fix" ? FIELD_FIX_ALL_COLUMNS : VIN_LEVEL_ALL_COLUMNS;
    const visibleTableColumns =
        activeTab === "field-fix" ? fieldFixVisibleCols : vinVisibleCols;

    const handleApplyVisibleColumns = useCallback(
        (nextOrdered: string[]) => {
            const clears =
                activeTab === "field-fix"
                    ? filterClearsForFieldFixColumns(nextOrdered)
                    : filterClearsForVinColumns(nextOrdered);
            if (activeTab === "field-fix") {
                setFieldFixVisibleCols(nextOrdered);
            } else {
                setVinVisibleCols(nextOrdered);
            }
            setDraftFilters((prev) => ({ ...prev, ...clears }));
            setAppliedFilters((prev) => ({ ...prev, ...clears }));
        },
        [activeTab],
    );

    const handleDownload = useCallback(
        async (format: "csv" | "excel" | "pdf", columnScope: "visible" | "all") => {
            const safeName =
                (activeTab === "field-fix" ? "field_fix_report" : "vin_level_report") +
                `_${new Date().toISOString().slice(0, 10)}`;

            const filterParams = filtersToApiParams(appliedFilters, activeTab);
            const columns =
                activeTab === "field-fix"
                    ? (columnScope === "visible"
                          ? FIELD_FIX_ALL_COLUMNS.filter((c) =>
                                fieldFixVisibleCols.includes(c),
                            )
                          : [...FIELD_FIX_ALL_COLUMNS])
                    : columnScope === "visible"
                      ? VIN_LEVEL_ALL_COLUMNS.filter((c) => vinVisibleCols.includes(c))
                      : [...VIN_LEVEL_ALL_COLUMNS];
            const hdrs =
                columns.length > 0
                    ? columns
                    : activeTab === "field-fix"
                      ? [...FIELD_FIX_ALL_COLUMNS]
                      : [...VIN_LEVEL_ALL_COLUMNS];

            setExporting(true);
            try {
                if (format === "csv" || format === "excel") {
                    const blob =
                        activeTab === "field-fix"
                            ? await api.search.exportReportsFieldFixesCsv({
                                  ...filterParams,
                                  columns: hdrs,
                              })
                            : await api.search.exportReportsVinsCsv({
                                  ...filterParams,
                                  columns: hdrs,
                              });
                    triggerBlobDownload(
                        blob,
                        `${safeName}.csv`,
                        format === "excel"
                            ? "application/vnd.ms-excel"
                            : "text/csv;charset=utf-8",
                    );
                } else if (activeTab === "field-fix") {
                    const exported = (await fetchAllForExport() as FieldFixSearchRow[]).map(
                        searchRowToFieldFixReportRow,
                    );
                    const rows = exported.map((r) =>
                        hdrs.map((col) => fieldFixExportValue(r, col)),
                    );
                    await downloadReportPdf(hdrs, rows, "Field Fix Report", `${safeName}.pdf`);
                } else {
                    const exported = (await fetchAllForExport() as VinSearchRow[]).map(
                        vinSearchRowToVinLevelReportRow,
                    );
                    const rows = exported.map((r) =>
                        hdrs.map((col) => vinExportValue(r, col)),
                    );
                    await downloadReportPdf(hdrs, rows, "VIN Level Report", `${safeName}.pdf`);
                }
            } finally {
                setExporting(false);
                setDownloadOpen(false);
            }
        },
        [
            activeTab,
            appliedFilters,
            fieldFixVisibleCols,
            vinVisibleCols,
            fetchAllForExport,
            totalRecords,
        ],
    );

    const tableBusy = loadingData || paging;
    const showTableOverlay = tableBusy;
    const initialTableLoading = loadingData && displayedItems.length === 0;

    return (
        <PageContainer>
            <PageContent className="max-w-none">
                <PagePanel className="p-6">
                    <h1 className="mb-5 text-[20px] font-semibold leading-tight text-[#111827]">
                        Reports Gallery
                    </h1>

                    <GalleryTabs value={activeTab} onChange={setActiveTab} />

                    {loadError && (
                        <div className="mb-4 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#B91C1C]">
                            {loadError}
                        </div>
                    )}

                    <FilterBarSection
                        activeTab={activeTab}
                        expanded={filtersExpanded}
                        onToggle={() => setFiltersExpanded((v) => !v)}
                        filters={draftFilters}
                        onChange={handleFilterChange}
                        onApply={handleApply}
                        onClear={handleClear}
                        regions={regions}
                        countries={countries}
                        vehicleModels={vehicleModels}
                        fieldFixPicklist={fieldFixPicklist}
                        cftNumbers={cftNumbers}
                        wscCodes={wscCodes}
                        tableColumns={allColumns}
                        visibleTableColumns={visibleTableColumns}
                        onApplyVisibleColumns={handleApplyVisibleColumns}
                    />

                    <div className="mt-6 mb-4 flex items-center justify-between">
                        <h2 className="text-[17px] font-semibold text-[#111827]">
                            {listHeading}
                            {!tableBusy && !loadError && (
                                <span className="ml-2 text-[13px] font-normal text-[#6B7280]">
                                    ({totalRecords})
                                </span>
                            )}
                        </h2>
                        <Button
                            onClick={() => setDownloadOpen(true)}
                            disabled={tableBusy || totalRecords === 0}
                            className="h-9 rounded-[8px] !border !border-[#D80C0C] !bg-white !text-[#D80C0C] px-4 shadow-none hover:!bg-[#FEF2F2] disabled:opacity-60"
                        >
                            <Download className="mr-2 h-4 w-4" />
                            Download Report
                        </Button>
                    </div>

                    <div className="relative">
                        {showTableOverlay ? (
                            <div
                                className="absolute inset-0 z-10 flex items-center justify-center rounded-[10px] bg-white/75 backdrop-blur-[1px]"
                                aria-live="polite"
                                aria-busy="true"
                            >
                                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-5 py-4 shadow-xl">
                                    <Loader2 className="h-5 w-5 animate-spin text-[#D80C0C]" />
                                    <span className="text-sm font-medium text-slate-700">
                                        Please wait...
                                    </span>
                                </div>
                            </div>
                        ) : null}
                        <div
                            className={cn(
                                showTableOverlay &&
                                    displayedItems.length > 0 &&
                                    "pointer-events-none opacity-40",
                            )}
                        >
                            {activeTab === "field-fix" ? (
                                <FieldFixReportTable
                                    rows={displayedItems as FieldFixReportRow[]}
                                    loading={initialTableLoading}
                                    onOpenDrilldown={openFieldFixDrilldown}
                                />
                            ) : (
                                <VinLevelReportTable
                                    rows={displayedItems as VinLevelReportRow[]}
                                    loading={initialTableLoading}
                                    onOpenDrilldown={openVinRowDrilldown}
                                />
                            )}
                        </div>
                    </div>

                    <UniversalSearchReleaseSheet
                        panel={releaseSheet?.panel ?? null}
                        row={releaseSheet?.row ?? null}
                        onOpenChange={(open) => {
                            if (!open) setReleaseSheet(null);
                        }}
                    />

                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        totalRecords={totalRecords}
                        endIndex={endIndex}
                        onPageChange={setCurrentPage}
                        disabled={tableBusy}
                        statusText={
                            paging
                                ? "Please wait..."
                                : undefined
                        }
                    />

                    <DownloadReportModal
                        open={downloadOpen}
                        onOpenChange={setDownloadOpen}
                        allColumns={[...allColumns]}
                        visibleColumns={visibleTableColumns}
                        onDownload={handleDownload}
                        disabled={totalRecords === 0}
                        exporting={exporting}
                    />
                </PagePanel>
            </PageContent>
        </PageContainer>
    );
}

/** Client-side PDF download rendered directly from row data (no DOM screenshot path). */
async function downloadReportPdf(
    headers: string[],
    rows: Array<Array<string | number | null | undefined>>,
    title: string,
    filename: string,
): Promise<void> {
    const doc = new jsPDF({
        orientation: "landscape",
        unit: "pt",
        format: "a4",
        compress: true,
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(String(title || "Report"), 24, 28, { maxWidth: pageWidth - 48 });

    const tableRows = rows.map((row) =>
        headers.map((_, idx) => {
            const value = row?.[idx];
            return value == null ? "" : String(value);
        }),
    );

    autoTable(doc, {
        startY: 40,
        head: [headers.map((h) => String(h))],
        body: tableRows,
        theme: "grid",
        margin: { left: 18, right: 18, bottom: 18 },
        styles: {
            font: "helvetica",
            fontSize: 7,
            cellPadding: 3,
            overflow: "linebreak",
            textColor: [17, 24, 39],
        },
        headStyles: {
            fillColor: [249, 250, 251],
            textColor: [106, 114, 130],
            fontStyle: "bold",
        },
    });

    doc.save(filename);
}

export default ReportsGallery;
