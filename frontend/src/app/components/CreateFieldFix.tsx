import React, { useState, useEffect, useCallback, useRef, ChangeEvent, useMemo } from "react";
import * as XLSX from "xlsx";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import i18n from "../../i18n";
import { FieldFix, type UserRole } from "../App";
import {
  api,
  triggerBlobDownload,
  Region,
  VehicleModel,
  Aggregate,
  SubAggregate,
  DBFieldFix,
  Country,
  FieldFixDocument,
  type ApprovalHistoryEntry,
  type WscMarketBucket,
} from "../../lib/api";
import { parseUuid } from "../../utils/parseRouteId";
import { campaignTypeToDb, campaignTypeToUi } from "../../utils/campaignType";
import {
  isFalconSyncedForVinValidate,
} from "../../lib/falconVinValidate";
import { matchCountryFromRows, resolveWscForVinSync } from "../../modules/code-generation/utils/wscResolution";
import {
  DrilldownMetric,
  DrilldownTable,
  type VinDrilldownRow,
} from "./field-fix/releaseDrilldown";
import { beginApiRequest, endApiRequest } from "../../lib/apiLoading";
import { useAuth } from "../../context/AuthContext";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Calendar } from "./ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import DropdownSelect from "../../components/common/DropdownSelect";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";
import { Checkbox } from "./ui/checkbox";
import { CheckCircle2, ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Download, Loader2, Save, Upload, X, Package, Clock, Eye, Trash2, FileText, Sparkles, Plus, RefreshCw, Search, Calendar as CalendarIcon } from "lucide-react";
import {
  FormField,
  type Part,
  type WorkProcedure,
  WorkProcedurePartMultiSelect,
} from "./field-fix";

import { Badge } from "./ui/badge";
import { Label } from "./ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "./ui/accordion";
import { DocumentPreview } from "./field-fix/DocumentPreview";
import {
  formatProductionDateDdMmYyyy,
  normalizeToStandardVinRow,
  productionDateRawFromRow,
} from "./field-fix/standardVinRow";
import { VIN_LIST_XLSX_HEADERS, vinTemplateRegionFromRaw } from "./field-fix/vinTemplate";
import { groupPartsIntoKitGroups } from "./field-fix/groupPartsIntoKitGroups";
import {
  getKitPartDisplayDescription,
  getKitPartDisplayJapanese,
  mergeKitPartsDescriptionsFromMaster,
  normalizeKitPartFromStorage,
  type MaterialDescriptionLike,
} from "../../modules/code-generation/utils/kitPartDisplay";
import { useFieldFixPartDescriptions } from "../../hooks/useFieldFixPartDescriptions";
import {
  enrichWscCodesForDisplay,
  mergeWscBucketsFromApi,
} from "../../modules/code-generation/utils/brdWscMarkets";
import "./CreateFieldFix.css";

/** Same mapping as App `deriveUserRole` — editing an existing campaign is QM Creator only. */
function derivePortalUserRole(selectedRole: string | null, user: { roles?: { code: string }[] } | null): UserRole {
  if (!user?.roles?.length) return "creator";
  const rawCode = selectedRole || user.roles[0]?.code || "";
  const code = rawCode.toUpperCase().replace(/\s+/g, "_");
  const map: Record<string, UserRole> = {
    ADMIN: "admin",
    CREATOR_QM: "creator",
    PST_L4_APPROVER: "pst_l4",
    QM_L4_APPROVER: "qm_l4",
    QM_L3_APPROVER: "qm_l3",
    CS_HQ_USER: "cshq",
    CS_APPROVER: "cs_approver",
    RC_USER: "ro",
    GD_USER: "gd",
    FIELD_FIX_VIEWER: "creator",
    APPROVER_L4: "qm_l4",
    CSHQ: "cshq",
    RC: "ro",
    GD: "gd",
    READ_ONLY: "creator",
  };
  return map[code] ?? "creator";
}

type UnmappedVinDetail = {
  vin: string;
  country_name?: string | null;
  bucket_code?: string | null;
};

function formatUnmappedVinPreview(
  details: UnmappedVinDetail[] | undefined,
  fallbackVins: string[]
): string {
  if (Array.isArray(details) && details.length > 0) {
    const parts = details.slice(0, 5).map((d) => {
      const country = d.country_name || "Unknown country";
      const bucket = d.bucket_code ? ` → bucket ${d.bucket_code}` : "";
      return `${d.vin} (${country}${bucket})`;
    });
    const suffix = details.length > 5 ? "..." : "";
    return `Unmapped VINs (country not covered by selected WSC codes): ${parts.join(", ")}${suffix}`;
  }
  return `Unmapped VINs: ${fallbackVins.slice(0, 5).join(", ")}${fallbackVins.length > 5 ? "..." : ""}`;
}

type FalconPreviewVinDetail = {
  vin: string;
  countryCode?: string | null;
  countryName?: string | null;
  country?: string | null;
};

function enrichFalconPreviewRowsWithVins(
  rows: any[],
  wscCodes: WscCode[],
  procedures: WorkProcedure[],
  vinDetailByProcedure: Record<string, FalconPreviewVinDetail[]>,
  countries: Country[]
): any[] {
  return rows.map((row) => {
    if (Array.isArray(row.vins) && row.vins.length > 0) return row;

    const orderNo = Number(row.order_number);
    const targetWsc = String(row.wsc_code || "").trim();
    if (!Number.isFinite(orderNo) || orderNo < 1 || !targetWsc) return row;

    const proc = procedures[orderNo - 1];
    if (!proc) return row;

    const details =
      vinDetailByProcedure[proc.id] ??
      vinDetailByProcedure[String(orderNo)] ??
      [];
    const vins: string[] = [];

    for (const d of details) {
      const vin = String(d.vin || "").trim().toUpperCase();
      if (!vin) continue;
      const uploadLookup = matchCountryFromRows(countries, {
        countryCode: d.countryCode,
        countryName: d.countryName ?? d.country,
      });
      const res = resolveWscForVinSync(
        {
          countryId: uploadLookup?.id ?? null,
          countryRegionId: uploadLookup?.region_id ?? null,
          countryMarketBucketId: uploadLookup?.wsc_market_bucket_id ?? null,
          countryMarketBucketCode: uploadLookup?.wsc_market_bucket_code ?? null,
        },
        wscCodes
      );
      if (res.resolved_wsc_code === targetWsc) {
        vins.push(vin);
      }
    }

    const sortedVins = [...vins].sort((a, b) => a.localeCompare(b));
    return {
      ...row,
      vins: sortedVins,
      vin_count: sortedVins.length || Number(row.vin_count) || 0,
    };
  });
}

function buildFalconPreviewVinDrilldownRows(
  previewRow: {
    wsc_code?: string;
    field_fix_code?: string;
    order_number?: number;
    vins?: string[];
  },
  vinDetailByVin: Map<string, FalconPreviewVinDetail>,
  countries: Country[],
  regions: Region[],
  wscCodes: WscCode[]
): VinDrilldownRow[] {
  const vins = Array.isArray(previewRow.vins) ? previewRow.vins : [];
  const wscCode = String(previewRow.wsc_code || "").trim();
  const wscEntry = wscCodes.find((w) => w.wsc_code === wscCode);

  return vins.map((vin) => {
    const detail = vinDetailByVin.get(vin);
    const uploadLookup = matchCountryFromRows(countries, {
      countryCode: detail?.countryCode,
      countryName: detail?.countryName ?? detail?.country,
    });
    const countryName = detail?.countryName || detail?.country || "—";
    const regionId = uploadLookup?.region_id;
    const regionName =
      wscEntry?.region_name ||
      (regionId ? regions.find((r) => r.id === regionId)?.name : null) ||
      "—";

    return {
      vin,
      wscCode: wscCode || "—",
      region: regionName,
      country: countryName,
      vinStatus: "Pending",
      completionDate: "—",
    };
  });
}

// Utility for conditionally joining class names
const cn = (...classes: (string | undefined | null | boolean)[]) => classes.filter(Boolean).join(" ");

function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  const kb = bytes / 1024;
  return `${Math.max(1, Math.round(kb)).toLocaleString()} KB`;
}

function parseVinProductionDate(value: unknown) {
  if (!value) return null;
  const normalized = String(value).trim();
  if (!normalized || normalized.toLowerCase() === "unknown") return null;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateRangeLabel(range: { from?: Date; to?: Date }) {
  if (!range.from && !range.to) return "";
  const formatDate = (date?: Date) =>
    date
      ? date.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })
      : "";
  const from = formatDate(range.from);
  const to = formatDate(range.to);
  return [from, to].filter(Boolean).join(" - ");
}

/** Standard 17-char VIN alphabet (no I, O, Q). Client-only validation; no master-table lookup. */
const VIN_FORMAT_REGEX = /^[A-HJ-NPR-Z0-9]{17}$/;

/** Match Mapping module DropdownSelect trigger overrides */
const MAPPING_DROPDOWN_TRIGGER_EXTRA =
  "h-11 !text-[#364153] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20 data-[placeholder]:!text-[#364153]";

/** Split DB / API comma-separated part numbers into tokens */
function splitStoredPartNumbers(raw: string | null | undefined): string[] {
  if (!raw || !String(raw).trim()) return [];
  return String(raw)
    .split(/,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Resolved part tokens for a work step (multi-select + legacy single) */
function parseProcedurePartNumbers(p: WorkProcedure): string[] {
  if (p.partNumbers && p.partNumbers.length > 0) return [...p.partNumbers];
  return splitStoredPartNumbers(p.partNumber);
}

function normalizeLoadedProcedure(p: any): WorkProcedure {
  return {
    id: String(p.id),
    description: p.description || "",
    laborTime: Number(p.laborTime ?? p.labor_time) || 0,
    partNumbers: Array.isArray(p.partNumbers)
      ? p.partNumbers.map(String)
      : splitStoredPartNumbers(p.partNumber || p.part_number),
    partNumber: p.partNumber || p.part_number || "",
  };
}

function procedurePayloadForApi(p: WorkProcedure): WorkProcedure {
  const nums = parseProcedurePartNumbers(p);
  const joined = nums.length ? nums.join(", ") : "";
  return { ...p, partNumber: joined, partNumbers: nums };
}

type VinValidationSummary = {
  totalEntries: number;
  uniqueVins: number;
  validFormatCount: number;
  invalidFormatCount: number;
  duplicatesMerged: number;
};

type UploadedVinMeta = {
  name: string;
  size: number;
  /** Stored in Azure via POST /vins/upload */
  serverUploaded?: boolean;
};

/** Map persisted `field_fix_vins` row (from GET field-fix) to Step 2 row shape */
function mapFieldFixVinToStepRow(v: Record<string, unknown>, i: number) {
  const vin = String(v.vin || "")
    .trim()
    .toUpperCase();
  const rawCountry = v.country_name ?? v.country_name_raw;
  const country =
    rawCountry != null &&
    String(rawCountry).trim() !== "" &&
    String(rawCountry).trim() !== "—"
      ? String(rawCountry).trim()
      : "Unknown";
  const prod =
    v.production_date != null && String(v.production_date).trim() !== ""
      ? String(v.production_date)
      : "Unknown";
  const modelName =
    v.model_name != null && String(v.model_name).trim() !== "" ? String(v.model_name).trim() : null;
  const vt =
    v.vehicle_type != null && String(v.vehicle_type).trim() !== "" ? String(v.vehicle_type).trim() : null;
  return {
    id: String(v.id ?? `vin-${i}-${vin}`),
    vin,
    country,
    type: vt || modelName || "FUSO",
    production_date: prod,
    country_id: v.country_id ?? null,
    region_id: v.region_id ?? v.effective_region_id ?? null,
    model_name: modelName,
    vehicle_type: vt,
  };
}

interface CreateFieldFixProps {
  onCancel: () => void;
  onSave: (fieldFix: FieldFix) => void;
}

const INITIAL_FORM_DATA: Partial<FieldFixFormData> = {
  currency: "USD",
  campaignType: "Service",
  severity: "Medium",
  parts: [],
  name: "",
  cftNumber: "",
  cftTeam: "",
  partsCost: null,
  laborCost: null,
  nonOemPartsCost: null,
  serviceCost: null,
  jimuhiCost: null,
  budgetAllocated: null,
  description: "",
  qmReleaseDate: "",
  targetEndDate: "",
  vehicleCategory: "Truck",
  vehicleModelId: null,
  aggregateId: null,
  subAggregateId: null,
  wscCode: "",
  wscCodes: [],
  kitPartNumber: "",
  kitParts: [],
  mftbcAccountingOrder: "",
  regionId: "",
  pqrTrpNumber: "",
  manufacturerKey: "",
  laborHours: 0,
  workSummary: "",
  totalVINs: 0,
  remarks: "",
  treatmentOfParts: "",
};
interface WscCode {
  region_id: string;
  region_code: string;
  region_name: string;
  wsc_code: string;
  wsc_bucket_code?: string;
  wsc_market_bucket_id?: string;
  subtext?: string;
}

interface ChildPart {
  id: string;
  partNumber: string;
  description: string;
  quantity: number;
  materialDescriptionId?: string;
}



interface KitPart {
  id: string;
  orderType: "FOC" | "Billable";
  kitPartNumber: string;
  descriptionEN: string;
  descriptionJAP: string;
  sourceOfSupply: string;
  noOfUnits: number;
  childParts: ChildPart[];
  isExpanded: boolean;
  isManual?: boolean;
  materialDescriptionId?: string;
}

interface FieldFixFormData {
  id?: string;
  name: string;
  campaignType: "Service" | "Recall" | "FBR";
  severity: string;
  cftNumber: string;
  cftTeam: string;
  partsCost?: number | null;
  laborCost?: number | null;
  nonOemPartsCost?: number | null;
  serviceCost?: number | null;
  jimuhiCost?: number | null;
  budgetAllocated: number | null;
  description: string;
  qmReleaseDate: string;
  targetEndDate: string;
  vehicleCategory: string;
  vehicleModelId: string | null;
  aggregateId: string | null;
  subAggregateId: string | null;
  wscCode: string;
  wscCodes: WscCode[];
  kitPartNumber: string;
  kitParts: KitPart[];
  mftbcAccountingOrder: string;
  regionId: string | null;
  pqrTrpNumber: string;
  /** QM Creator's Identification → Manufacturer Key (free-text, optional). */
  manufacturerKey: string;
  laborHours: number;
  workSummary: string;
  totalVINs: number;
  remarks: string;
  currency: string;
  treatmentOfParts?: string;
  parts?: Part[];
  workProcedures?: WorkProcedure[];
  vinList?: any[];
  ffQmCodeNumber?: string;
  /** Calendar date (YYYY-MM-DD) when the QM creator started this field fix; drives auto target date */
  fieldFixStartedAt?: string;
  targetDateOverridden?: boolean;
  cftType?: string;
  workDescription?: string;
  affectedModels?: string; // New
  countries?: string; // New
  countryName?: string;
}

type CreateFieldFixStepErrors = Partial<
  Record<
    | "name"
    | "cftNumber"
    | "cftTeam"
    | "partsCost"
    | "laborCost"
    | "nonOemPartsCost"
    | "serviceCost"
    | "qmReleaseDate"
    | "targetEndDate"
    | "aggregateId"
    | "wscCodes"
    | "workSummary"
    | "description"
    | "workProcedure"
    | "step3Vins"
    | "kitParts",
    string
  >
>;

function validateCreateFieldFixStep1(fd: Partial<FieldFixFormData>): CreateFieldFixStepErrors {
  const e: CreateFieldFixStepErrors = {};
  if (!(fd.name || "").trim()) e.name = "This field is required.";
  if (!(fd.cftNumber || "").trim()) e.cftNumber = "This field is required.";
  if (!(fd.cftTeam || "").trim()) e.cftTeam = "This field is required.";
  if (fd.partsCost == null) e.partsCost = "This field is required.";
  if (fd.laborCost == null) e.laborCost = "This field is required.";
  if (fd.nonOemPartsCost == null) e.nonOemPartsCost = "This field is required.";
  if (fd.serviceCost == null) e.serviceCost = "This field is required.";
  if (!(fd.qmReleaseDate || "").trim()) e.qmReleaseDate = "This field is required.";
  if (!(fd.targetEndDate || "").trim()) e.targetEndDate = "This field is required.";
  if (!fd.aggregateId) e.aggregateId = "This field is required.";
  if (!(fd.wscCodes || []).length) {
    e.wscCodes = "WSC codes are required. Select a CFT number and wait for master data to load, or choose a CFT that includes WSC data.";
  }
  return e;
}

function validateCreateFieldFixStep2(
  fd: Partial<FieldFixFormData>,
  workProcedures: WorkProcedure[],
  vinRowsByStep: Record<string, any[]>,
  partsNotApplicable: boolean
): CreateFieldFixStepErrors {
  const e: CreateFieldFixStepErrors = {};
  const wsc = fd.wscCodes?.[0]?.wsc_code;
  if (!wsc) {
    e.workProcedure = "No WSC code available. Complete Step 1 first.";
    return e;
  }
  const procs = workProcedures;
  if (!Array.isArray(procs) || procs.length === 0) {
    e.workProcedure = "Add at least one work procedure step.";
    return e;
  }
  for (const p of procs) {
    const stepKey = `step-${p.id}`;
    const vins = vinRowsByStep[stepKey] || [];
    if (!(p.description || "").trim()) {
      e.workProcedure = "Each work step needs a step description.";
      return e;
    }
    if (vins.length === 0) {
      e.workProcedure = "Each work step requires a VIN list upload.";
      return e;
    }
    if ((p.laborTime ?? 0) <= 0) {
      e.workProcedure = "Enter labor hours greater than zero for each work step.";
      return e;
    }
  }
  if (!(fd.description || "").trim()) e.description = "This field is required.";
  if (!(fd.workSummary || "").trim()) e.workSummary = "This field is required.";
  if (!partsNotApplicable) {
    const kits = fd.kitParts || [];
    for (const kp of kits) {
      const kitDesc = `${kp.descriptionEN || ""}${kp.descriptionJAP || ""}`.trim();
      if (!kitDesc) {
        e.kitParts = "Each kit needs a description (English or Japanese) before continuing.";
        return e;
      }
      for (const c of kp.childParts || []) {
        if (!(c.description || "").trim()) {
          e.kitParts = "Each component line under a kit needs a description.";
          return e;
        }
      }
    }
  }
  return e;
}

function validateCreateFieldFixStep3(
  vinRows: any[],
  vinValidation: { validated: boolean; invalid: string[]; summary?: VinValidationSummary }
): CreateFieldFixStepErrors {
  const e: CreateFieldFixStepErrors = {};
  if (vinRows.length === 0) {
    e.step3Vins = "Upload at least one VIN in Step 2 before continuing.";
    return e;
  }
  if (!vinValidation.validated) {
    e.step3Vins = 'Click "Validate VIN List" and resolve any issues before continuing.';
    return e;
  }
  if (vinValidation.invalid.length > 0) {
    e.step3Vins = "Invalid VINs must be corrected before continuing.";
    return e;
  }
  return e;
}

export function CreateFieldFix({ onCancel, onSave }: CreateFieldFixProps) {
  const { t } = useTranslation();
  const { user, selectedRole } = useAuth();
  const portalUserRole = useMemo(() => derivePortalUserRole(selectedRole, user), [selectedRole, user]);

  const [step, setStep] = useState(1);
  const [partsNotApplicable, setPartsNotApplicable] = useState(false);
  const [isFetchingCft, setIsFetchingCft] = useState(false);
  const [materialDescriptions, setMaterialDescriptions] = useState<MaterialDescriptionLike[]>([]);

  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const [closePromptBusy, setClosePromptBusy] = useState(false);

  const [regions, setRegions] = useState<Region[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [displayWscBuckets, setDisplayWscBuckets] = useState<WscMarketBucket[]>([]);
  const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);
  const [aggregates, setAggregates] = useState<Aggregate[]>([]);
  const [subAggregates, setSubAggregates] = useState<SubAggregate[]>([]);
  const [cftList, setCftList] = useState<Array<{ cft_number: string; wsc_code: string; kit_part_number: string; campaign_type?: string }>>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [searchParams] = useSearchParams();
  const editId = useMemo(() => parseUuid(searchParams.get("edit")), [searchParams]);
  /** Status when edit payload was loaded — used to offer "direct to returner" on final step. */
  const [editInitialStatus, setEditInitialStatus] = useState<string | null>(null);
  const [approvalHistoryEdit, setApprovalHistoryEdit] = useState<ApprovalHistoryEntry[]>([]);
  const [finalSubmitBusy, setFinalSubmitBusy] = useState(false);

  const [formData, setFormData] = useState<Partial<FieldFixFormData>>(INITIAL_FORM_DATA);
  const kitsHydratedFromDbRef = useRef(false);
  /** CFT number on the field fix when edit/draft payload was loaded. */
  const editHydratedCftRef = useRef<string | null>(null);
  /** Last CFT we successfully hydrated from master (avoids stale UI after A→B→A). */
  const lastHydratedCftRef = useRef<string | null>(null);
  /** Latest master CFT payload for WSC subtext recompute (e.g. after VIN upload). */
  const lastMasterForCftRef = useRef<{ country_ids?: string[] | null; wsc_codes?: unknown } | null>(null);

  useEffect(() => {
    api.masterCft
      .getMaterialDescriptions()
      .then((rows) => setMaterialDescriptions(Array.isArray(rows) ? rows : []))
      .catch(() => setMaterialDescriptions([]));
  }, []);

  const effectiveFieldFixId = useMemo(() => {
    return editId ?? parseUuid(formData.id) ?? undefined;
  }, [editId, formData.id]);

  const { resolveDescription: resolvePartDescription } = useFieldFixPartDescriptions(formData.cftNumber);

  const resolvePersistedPartDescription = useCallback(
    (partNumber: string, description: string | null | undefined) => {
      const raw = resolvePartDescription({
        part_number: partNumber,
        description: description ?? null,
      });
      return raw === "—" ? "" : raw;
    },
    [resolvePartDescription],
  );

  useEffect(() => {
    setFormData((prev: Partial<FieldFixFormData>) => {
      const allCostsEmpty =
        prev.partsCost == null &&
        prev.laborCost == null &&
        prev.nonOemPartsCost == null &&
        prev.serviceCost == null;

      if (allCostsEmpty && prev.budgetAllocated == null) return prev;

      const total =
        (Number(prev.partsCost) || 0) +
        (Number(prev.laborCost) || 0) +
        (Number(prev.nonOemPartsCost) || 0) +
        (Number(prev.serviceCost) || 0) +
        (prev.jimuhiCost != null ? Number(prev.jimuhiCost) || 0 : 0);

      const current = Number(prev.budgetAllocated) || 0;
      if (total === current) return prev;
      return { ...prev, budgetAllocated: total };
    });
  }, [formData.partsCost, formData.laborCost, formData.nonOemPartsCost, formData.serviceCost, formData.jimuhiCost]);

  const [parts, setParts] = useState<Part[]>([
    { id: "1", partNumber: "", description: "", quantity: 1, orderType: "FOC", isAlternative: false, sourceOfSupply: "" },
  ]);

  const [workProcedures, setWorkProcedures] = useState<WorkProcedure[]>([]);

  /** Kit + standalone-only part options (child line items excluded unless opened via kit) */
  const childPartNumberSet = useMemo(() => {
    const s = new Set<string>();
    (formData.kitParts || []).forEach((kp: KitPart) => {
      (kp.childParts || []).forEach((c: ChildPart) => {
        const pn = String(c.partNumber || "").trim();
        if (pn) s.add(pn);
      });
    });
    return s;
  }, [formData.kitParts]);

  const procedurePartOptions = useMemo(() => {
    const opts: string[] = [];
    const seen = new Set<string>();
    (formData.kitParts || []).forEach((kp: KitPart) => {
      const kn = String(kp.kitPartNumber || "").trim();
      if (kn && !seen.has(kn)) {
        seen.add(kn);
        opts.push(kn);
      }
    });
    (parts || []).forEach((p: Part) => {
      const pn = String(p.partNumber || "").trim();
      if (!pn || seen.has(pn)) return;
      if (childPartNumberSet.has(pn)) return;
      seen.add(pn);
      opts.push(pn);
    });
    return opts.sort((a, b) => a.localeCompare(b));
  }, [formData.kitParts, parts, childPartNumberSet]);

  const proceduresFlat = workProcedures;

  const [vinRowsByStep, setVinRowsByStep] = useState<Record<string, any[]>>({});
  const [vinUploadMetaByStep, setVinUploadMetaByStep] = useState<Record<string, UploadedVinMeta>>({});
  const vinRows = useMemo(() => {
    const allVins: any[] = [];
    Object.values(vinRowsByStep).forEach(vins => {
      if (Array.isArray(vins)) {
        allVins.push(...vins);
      }
    });
    // Remove duplicates by vin
    const uniqueVins = Array.from(new Map(allVins.map(item => [item.vin, item])).values());
    return uniqueVins;
  }, [vinRowsByStep]);

  const vinDetailByVin = useMemo(() => {
    const map = new Map<string, FalconPreviewVinDetail>();
    workProcedures.forEach((proc) => {
      const stepKey = `step-${proc.id}`;
      const rows = vinRowsByStep[stepKey] || [];
      rows.forEach((r: any) => {
        const vin = String(r?.vin || "").trim().toUpperCase();
        if (!vin) return;
        map.set(vin, {
          vin,
          countryCode: r?.countryCode ?? null,
          countryName: r?.country ?? null,
          country: r?.country ?? null,
        });
      });
    });
    return map;
  }, [workProcedures, vinRowsByStep]);

  const [additionalDocuments, setAdditionalDocuments] = useState<File[]>([]);
  /** First created field fix id after technical docs were uploaded to blob (for authenticated preview/download). */
  const [technicalDocsFieldFixId, setTechnicalDocsFieldFixId] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewType, setPreviewType] = useState<"cover_letter" | "work_order" | "vin_list" | "uploaded_file">("cover_letter");
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [generatingDocuments, setGeneratingDocuments] = useState(false);
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const [vinModalOpen, setVinModalOpen] = useState(false);
  const [vinPage, setVinPage] = useState(1);
  const [vinSearchQuery, setVinSearchQuery] = useState("");
  const [vinDateRange, setVinDateRange] = useState<{ from?: Date; to?: Date }>({});
  const [isVinDatePopoverOpen, setIsVinDatePopoverOpen] = useState(false);
  const [vinShowInvalidOnly, setVinShowInvalidOnly] = useState(false);
  const [documentsConfirmed, setDocumentsConfirmed] = useState({ coverLetter: false, workOrder: false });
  const [vinValidation, setVinValidation] = useState<{
    validated: boolean;
    invalid: string[];
    summary?: VinValidationSummary;
    validatedAt?: string;
  }>({ validated: false, invalid: [] });
  const [vinListDirty, setVinListDirty] = useState(false);
  const [stepFieldErrors, setStepFieldErrors] = useState<CreateFieldFixStepErrors>({});
  const [falconPreviewOpen, setFalconPreviewOpen] = useState(false);
  const [falconPreviewLoading, setFalconPreviewLoading] = useState(false);
  const [falconPreviewError, setFalconPreviewError] = useState<string | null>(null);
  const [falconPreviewRows, setFalconPreviewRows] = useState<any[]>([]);
  const [expandedPreviewRows, setExpandedPreviewRows] = useState<Set<number>>(new Set());
  const [falconPreviewVinPages, setFalconPreviewVinPages] = useState<Record<number, number>>({});
  const [falconSyncSuccessMessage, setFalconSyncSuccessMessage] = useState<string | null>(null);
  const [dzsConfirmSyncOpen, setDzsConfirmSyncOpen] = useState(false);
  const [falconConfirmError, setFalconConfirmError] = useState<string | null>(null);
  const [kitPartsPreviewOpen, setKitPartsPreviewOpen] = useState(false);
  const [kitPartsPage, setKitPartsPage] = useState(1);
  const [wscExpanded, setWscExpanded] = useState(false);
  const KIT_PARTS_PER_PAGE = 10;
  const VINS_PER_PAGE = 10;
  const FALCON_PREVIEW_VINS_PER_PAGE = 10;

  /** Consolidated unique VIN rows (sorted) for validation modal — same list as `vinRows`, with format flag. */
  const consolidatedVinDisplayRows = useMemo(() => {
    return [...vinRows]
      .map((r: any) => {
        const v = String(r?.vin || "").trim().toUpperCase();
        return {
          ...r,
          vin: v,
          formatValid: VIN_FORMAT_REGEX.test(v),
        };
      })
      .sort((a, b) => String(a.vin).localeCompare(String(b.vin)));
  }, [vinRows]);

  const filteredVinDisplayRows = useMemo(() => {
    const query = vinSearchQuery.trim().toUpperCase();
    return consolidatedVinDisplayRows.filter((row: any) => {
      if (vinShowInvalidOnly && row.formatValid) {
        return false;
      }

      if (query && !String(row.vin || "").toUpperCase().includes(query)) {
        return false;
      }

      if (vinDateRange.from || vinDateRange.to) {
        const parsed = parseVinProductionDate(row.production_date);
        if (!parsed) return false;

        if (vinDateRange.from) {
          const from = new Date(vinDateRange.from);
          from.setHours(0, 0, 0, 0);
          if (parsed < from) return false;
        }

        if (vinDateRange.to) {
          const to = new Date(vinDateRange.to);
          to.setHours(23, 59, 59, 999);
          if (parsed > to) return false;
        }
      }

      return true;
    });
  }, [consolidatedVinDisplayRows, vinDateRange, vinSearchQuery, vinShowInvalidOnly]);

  const vinTotalPages = Math.max(1, Math.ceil(filteredVinDisplayRows.length / VINS_PER_PAGE));
  const vinStartIndex = filteredVinDisplayRows.length === 0 ? 0 : (vinPage - 1) * VINS_PER_PAGE;
  const vinEndIndex = Math.min(vinStartIndex + VINS_PER_PAGE, filteredVinDisplayRows.length);
  const paginatedVinRows = filteredVinDisplayRows.slice(vinStartIndex, vinEndIndex);
  const invalidVinFilterCount = vinValidation.summary?.invalidFormatCount ?? vinValidation.invalid.length;

  const totalUploadedVinEntries = useMemo(
    () =>
      Object.values(vinRowsByStep).reduce((total, rows) => {
        if (!Array.isArray(rows)) return total;
        return total + rows.filter((row) => String(row?.vin || "").trim()).length;
      }, 0),
    [vinRowsByStep]
  );

  const vinUploadSummaries = useMemo(
    () =>
      Object.entries(vinUploadMetaByStep)
        .filter(([stepKey]) => (vinRowsByStep[stepKey] || []).length > 0)
        .map(([stepKey, meta]) => ({
          stepKey,
          ...meta,
          vinCount: (vinRowsByStep[stepKey] || []).length,
        })),
    [vinRowsByStep, vinUploadMetaByStep]
  );

  const vinUploadCard = useMemo(() => {
    if (vinUploadSummaries.length === 1) {
      const [file] = vinUploadSummaries;
      return {
        title: file.name,
        subtitle: `${formatFileSize(file.size)}${file.vinCount ? ` • ${file.vinCount.toLocaleString()} VINs` : ""}`,
      };
    }
    if (vinUploadSummaries.length > 1) {
      const totalSize = vinUploadSummaries.reduce((sum, file) => sum + file.size, 0);
      return {
        title: `${vinUploadSummaries.length} VIN source files uploaded`,
        subtitle: `${formatFileSize(totalSize)} • ${totalUploadedVinEntries.toLocaleString()} VIN rows prepared`,
      };
    }
    if (totalUploadedVinEntries > 0) {
      return {
        title: "VIN list prepared from Step 2",
        subtitle: `${totalUploadedVinEntries.toLocaleString()} VIN rows ready for validation`,
      };
    }
    return null;
  }, [totalUploadedVinEntries, vinUploadSummaries]);

  useEffect(() => {
    setVinPage(1);
  }, [vinSearchQuery, vinDateRange, vinShowInvalidOnly]);

  useEffect(() => {
    if (vinPage > vinTotalPages) {
      setVinPage(vinTotalPages);
    }
  }, [vinPage, vinTotalPages]);

  const validateStepForNext = useCallback(
    (currentStep: number): boolean => {
      let next: CreateFieldFixStepErrors = {};
      if (currentStep === 1) next = validateCreateFieldFixStep1(formData);
      else if (currentStep === 2)
        next = validateCreateFieldFixStep2(
          formData,
          workProcedures,
          vinRowsByStep,
          partsNotApplicable,
        );
      else if (currentStep === 3) next = validateCreateFieldFixStep3(vinRows, vinValidation);
      setStepFieldErrors(next);
      return Object.keys(next).length === 0;
    },
    [formData, workProcedures, vinRowsByStep, vinRows, vinValidation, partsNotApplicable]
  );

  const handleNextStep = useCallback(() => {
    if (!validateStepForNext(step)) {
      toast.error(i18n.t("fieldFix.toastCompleteRequiredFields"));
      return;
    }
    setStepFieldErrors({});
    setStep((s) => s + 1);
  }, [step, validateStepForNext]);

  useEffect(() => {
    setStepFieldErrors({});
  }, [step]);

  /** One shared work-procedure list for create flow (WSC segregation is for post–CS→RO, not here). */
  useEffect(() => {
    if (!formData.wscCodes || formData.wscCodes.length === 0) return;
    setWorkProcedures((prev) => {
      if (prev.length > 0) return prev;
      return [{ id: String(Date.now()), description: "", laborTime: 0, partNumbers: [] }];
    });
  }, [formData.wscCodes]);

  const [isValidatingVinsDemo, setIsValidatingVinsDemo] = useState(false);
  const [isValidatingVinsFalcon, setIsValidatingVinsFalcon] = useState(false);
  const [falconFieldFixCode, setFalconFieldFixCode] = useState<string | null>(null);
  const [falconSyncStatus, setFalconSyncStatus] = useState<string | null>(null);
  const [falconSynced, setFalconSynced] = useState<boolean | null>(null);
  const [falconApiConfigured, setFalconApiConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.fieldFixes
      .getFalconConfig()
      .then((cfg) => {
        if (!cancelled) setFalconApiConfigured(Boolean(cfg?.falcon_api_configured));
      })
      .catch(() => {
        if (!cancelled) setFalconApiConfigured(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const storedFalconFieldFixCodes =
    falconFieldFixCode ||
    (formData as { falcon_field_fix_code?: string }).falcon_field_fix_code ||
    "";

  const falconAlreadySynced = Boolean(String(storedFalconFieldFixCodes).trim());

  const falconVinSyncEligible = isFalconSyncedForVinValidate({
    falconFieldFixCode: storedFalconFieldFixCodes,
    falconSyncStatus,
    falconSynced,
  });

  const falconVinValidateReady = Boolean(
    effectiveFieldFixId &&
      String(storedFalconFieldFixCodes).trim() &&
      falconVinSyncEligible &&
      falconApiConfigured === true
  );

  const falconVinValidateDisabledReason = useMemo(() => {
    if (falconApiConfigured === false) return t("fieldFix.falconValidateRequiresConfig");
    if (!effectiveFieldFixId) return t("fieldFix.falconValidateRequiresSave");
    if (!String(storedFalconFieldFixCodes).trim() || !falconVinSyncEligible) {
      return t("fieldFix.falconValidateRequiresSync");
    }
    return undefined;
  }, [
    falconApiConfigured,
    effectiveFieldFixId,
    storedFalconFieldFixCodes,
    falconVinSyncEligible,
    t,
  ]);

  const applyVinValidationToRows = (
    vinMetadata: Record<string, any>,
    nextValidation: {
      validated: true;
      invalid: string[];
      summary: VinValidationSummary;
      validatedAt: string;
    }
  ) => {
    setVinRowsByStep((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((stepKey) => {
        next[stepKey] = next[stepKey].map((row) => {
          const v = String(row.vin || "").trim().toUpperCase();
          const meta = vinMetadata[v];
          if (meta) {
            return {
              ...row,
              country: meta.country || row.country,
              country_id: meta.country_id || row.country_id,
              region_id: meta.region_id || row.region_id,
              type: meta.type || row.type,
              production_date: meta.production_date || row.production_date,
            };
          }
          return row;
        });
      });
      return next;
    });
    setVinValidation(nextValidation);
    setVinListDirty(false);
  };

  const persistVinValidationIfSaved = async (nextValidation: typeof vinValidation) => {
    const ffId = effectiveFieldFixId;
    if (ffId) {
      try {
        await api.fieldFixes.patchVinValidation(String(ffId), {
          vin_validation_state: nextValidation,
        });
      } catch (patchErr) {
        console.error("Persist VIN validation failed:", patchErr);
      }
    }
  };

  const collectVinListForValidation = () => {
    let totalEntries = 0;
    Object.values(vinRowsByStep).forEach((rows) => {
      if (Array.isArray(rows)) {
        rows.forEach((r) => {
          if (String(r?.vin || "").trim()) totalEntries++;
        });
      }
    });
    const uniqueVinStrings = Array.from(
      new Set(
        (vinRows || [])
          .map((r: { vin?: string }) => String(r?.vin || "").trim().toUpperCase())
          .filter((v: string) => v.length > 0)
      )
    );
    const invalid = uniqueVinStrings.filter((v: string) => !VIN_FORMAT_REGEX.test(v));
    const duplicatesMerged = Math.max(0, totalEntries - uniqueVinStrings.length);
    const validForApi = uniqueVinStrings.filter((v: string) => VIN_FORMAT_REGEX.test(v));
    return { totalEntries, uniqueVinStrings, invalid, duplicatesMerged, validForApi };
  };

  const handleDemoValidateVinList = async () => {
    const { totalEntries, uniqueVinStrings, invalid, duplicatesMerged, validForApi } =
      collectVinListForValidation();

    setIsValidatingVinsDemo(true);
    try {
      const vinMetadata: Record<string, any> = {};
      if (validForApi.length > 0) {
        const response = await api.vins.validate(validForApi);
        if (response && Array.isArray(response.valid)) {
          response.valid.forEach((item) => {
            vinMetadata[item.vin.toUpperCase()] = {
              country: item.country_name,
              country_id: item.country_id,
              region_id: item.region_id,
              type: item.model_name,
              production_date: item.production_date,
            };
          });
        }
      }

      const validatedAt = new Date().toISOString();
      const nextValidation = {
        validated: true as const,
        invalid,
        summary: {
          totalEntries,
          uniqueVins: uniqueVinStrings.length,
          validFormatCount: Math.max(0, uniqueVinStrings.length - invalid.length),
          invalidFormatCount: invalid.length,
          duplicatesMerged,
        },
        validatedAt,
      };
      applyVinValidationToRows(vinMetadata, nextValidation);
      await persistVinValidationIfSaved(nextValidation);

      setVinSearchQuery("");
      setVinDateRange({});
      setIsVinDatePopoverOpen(false);
      setVinShowInvalidOnly(false);
      setVinPage(1);
      setVinModalOpen(true);
    } catch (err) {
      console.error("VIN validation failed:", err);
      toast.error(i18n.t("fieldFix.toastVinValidateFailed"));
    } finally {
      setIsValidatingVinsDemo(false);
    }
  };

  const handleFalconValidateVinList = async () => {
    const ffId = editId || formData.id;
    if (!ffId) {
      toast.error(t("fieldFix.falconValidateRequiresSave"));
      return;
    }
    if (falconApiConfigured === false) {
      toast.error(t("fieldFix.falconValidateRequiresConfig"));
      return;
    }
    if (!falconVinValidateReady) {
      toast.error(falconVinValidateDisabledReason || t("fieldFix.falconValidateRequiresSync"));
      return;
    }

    const { totalEntries, uniqueVinStrings, invalid, duplicatesMerged, validForApi } =
      collectVinListForValidation();

    setIsValidatingVinsFalcon(true);
    try {
      const vinMetadata: Record<string, any> = {};
      if (validForApi.length > 0) {
        const response = await api.vins.validate(validForApi);
        if (response && Array.isArray(response.valid)) {
          response.valid.forEach((item) => {
            vinMetadata[item.vin.toUpperCase()] = {
              country: item.country_name,
              country_id: item.country_id,
              region_id: item.region_id,
              type: item.model_name,
              production_date: item.production_date,
            };
          });
        }
      }

      let falconInvalid: string[] = [];
      const falcon = await api.fieldFixes.validateFalconVins({
        chassisNumbers: validForApi,
        fieldFixId: String(ffId),
      });
      if (Array.isArray(falcon.warnings) && falcon.warnings.length > 0) {
        toast.warning(t("fieldFix.falconValidatePartialWarning"));
      }
      const failed = Array.isArray(falcon.failedVins) ? falcon.failedVins : [];
      falconInvalid = failed
        .map((row) =>
          typeof row === "string"
            ? row
            : String((row as { chassisNumber?: string })?.chassisNumber || "")
        )
        .map((v) => v.trim().toUpperCase())
        .filter(Boolean);

      const allInvalid = Array.from(
        new Set([...invalid, ...falconInvalid].map((v) => v.trim().toUpperCase()).filter(Boolean))
      );
      const validatedAt = new Date().toISOString();
      const nextValidation = {
        validated: true as const,
        invalid: allInvalid,
        summary: {
          totalEntries,
          uniqueVins: uniqueVinStrings.length,
          validFormatCount: Math.max(0, uniqueVinStrings.length - allInvalid.length),
          invalidFormatCount: allInvalid.length,
          duplicatesMerged,
        },
        validatedAt,
      };
      applyVinValidationToRows(vinMetadata, nextValidation);
      await persistVinValidationIfSaved(nextValidation);

      setVinSearchQuery("");
      setVinDateRange({});
      setIsVinDatePopoverOpen(false);
      setVinShowInvalidOnly(false);
      setVinPage(1);
      setVinModalOpen(true);
    } catch (err) {
      console.error("Falcon VIN validation failed:", err);
      const msg = err instanceof Error ? err.message : i18n.t("fieldFix.toastVinValidateFailed");
      toast.error(msg);
    } finally {
      setIsValidatingVinsFalcon(false);
    }
  };

  const handleOpenVinList = useCallback(() => {
    if (!consolidatedVinDisplayRows.length) {
      toast.error(i18n.t("fieldFix.toastNoVinsPreview"));
      return;
    }
    setVinSearchQuery("");
    setVinDateRange({});
    setIsVinDatePopoverOpen(false);
    setVinShowInvalidOnly(false);
    setVinPage(1);
    setVinModalOpen(true);
  }, [consolidatedVinDisplayRows.length]);

  const buildVinListExportRows = useCallback((rowsToExport: Record<string, unknown>[]) => {
    return rowsToExport.map((raw: Record<string, unknown>) => {
      const std = normalizeToStandardVinRow(raw, { defaultCountry: formData.countryName });
      const td = raw.target_date != null && String(raw.target_date).trim() !== ""
        ? (() => {
            try {
              return new Date(String(raw.target_date)).toISOString().split("T")[0];
            } catch {
              return String(raw.target_date);
            }
          })()
        : "";
      return {
        VIN: std.vin,
        Type: std.type,
        "Production Date": std.productionDateDisplay,
        Region: vinTemplateRegionFromRaw(raw) || "—",
        Country: std.country,
        Status: raw.status != null ? String(raw.status) : "",
        "Labor Hours": raw.labor_hours != null && raw.labor_hours !== "" ? String(raw.labor_hours) : "",
        "Target Date": td,
        Validation: VIN_FORMAT_REGEX.test(std.vin) ? "Valid" : "Invalid format",
      };
    });
  }, [formData.countryName]);

  const handleDownloadVinList = useCallback(() => {
    if (!consolidatedVinDisplayRows.length) {
      toast.error(i18n.t("fieldFix.toastNoVinsDownload"));
      return;
    }

    const header = [...VIN_LIST_XLSX_HEADERS, "Validation"];
    const rows = buildVinListExportRows(consolidatedVinDisplayRows);
    const emptyRow = Object.fromEntries(header.map((h) => [h, ""]));
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [emptyRow], { header });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "VIN List");
    const suffix = (formData.cftNumber || "field-fix").replace(/[^a-z0-9-_]+/gi, "_");
    XLSX.writeFile(wb, `${suffix}_vin_list.xlsx`);
  }, [buildVinListExportRows, consolidatedVinDisplayRows, formData.cftNumber]);

  const handleDownloadInvalidVinList = useCallback(() => {
    const invalidSet = new Set((vinValidation.invalid || []).map((vin) => String(vin).trim().toUpperCase()));
    const invalidRows = consolidatedVinDisplayRows.filter((row: Record<string, unknown>) =>
      invalidSet.has(String(row.vin || "").trim().toUpperCase())
    );

    if (!invalidRows.length) {
      toast.error(i18n.t("fieldFix.toastNoVinsDownload"));
      return;
    }

    const header = [...VIN_LIST_XLSX_HEADERS, "Validation"];
    const rows = buildVinListExportRows(invalidRows);
    const emptyRow = Object.fromEntries(header.map((h) => [h, ""]));
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [emptyRow], { header });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Invalid VINs");
    const suffix = (formData.cftNumber || "field-fix").replace(/[^a-z0-9-_]+/gi, "_");
    XLSX.writeFile(wb, `${suffix}_invalid_vins.xlsx`);
  }, [buildVinListExportRows, consolidatedVinDisplayRows, formData.cftNumber, vinValidation.invalid]);

  const handleDownloadValidatedListExport = useCallback(async () => {
    const fid = effectiveFieldFixId;
    if (!fid) {
      toast.error(i18n.t("fieldFix.toastSaveFirstForExport"));
      return;
    }
    try {
      const suffix = (formData.cftNumber || "field-fix").replace(/[^a-z0-9-_]+/gi, "_");
      await api.fieldFixes.downloadValidatedVinsExportToFile(fid, `${suffix}_validated_vins.csv`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Could not download export.";
      toast.error(msg);
    }
  }, [effectiveFieldFixId, formData.cftNumber]);

  const getVinByProcedure = useCallback(() => {
    const procs = workProcedures;
    const out: Record<string, string[]> = {};
    procs.forEach((p: WorkProcedure, idx: number) => {
      const stepKey = `step-${p.id}`;
      const vins = (vinRowsByStep[stepKey] || [])
        .map((r: any) => String(r?.vin || "").trim().toUpperCase())
        .filter(Boolean);
      out[p.id] = vins;
      out[String(idx + 1)] = vins;
    });
    return out;
  }, [workProcedures, vinRowsByStep]);

  const getVinDetailByProcedure = useCallback(() => {
    const procs = workProcedures;
    const out: Record<
      string,
      {
        vin: string;
        countryName: string | null;
        countryCode: string | null;
        country: string | null;
        model_name?: string | null;
        vehicle_type?: string | null;
        type?: string | null;
        production_date?: string | Date | null;
      }[]
    > = {};
    procs.forEach((p: WorkProcedure, idx: number) => {
      const stepKey = `step-${p.id}`;
      const rows = vinRowsByStep[stepKey] || [];
      const details = rows
        .map((r: any) => {
          const vin = String(r?.vin || "").trim().toUpperCase();
          if (!vin) return null;
          const raw = r?.country;
          const unknown =
            raw == null ||
            String(raw).trim() === "" ||
            String(raw).trim() === "Unknown" ||
            String(raw).trim() === "—";
          const countryName = unknown ? null : String(raw).trim();
          const cc = r?.countryCode != null && String(r.countryCode).trim() !== "" ? String(r.countryCode).trim() : null;
          const modelName = r?.model_name ?? r?.modelName ?? null;
          const typeStr =
            r?.type != null && String(r.type).trim() !== "" && String(r.type).trim() !== "—"
              ? String(r.type).trim()
              : null;
          return {
            vin,
            countryName,
            countryCode: cc,
            country: countryName,
            model_name: modelName,
            vehicle_type: r?.vehicle_type ?? r?.vehicleType ?? typeStr ?? modelName ?? null,
            type: typeStr ?? modelName ?? null,
            production_date: r?.production_date ?? r?.productionDate ?? null,
          };
        })
        .filter(Boolean) as {
          vin: string;
          countryName: string | null;
          countryCode: string | null;
          country: string | null;
          model_name?: string | null;
          vehicle_type?: string | null;
          type?: string | null;
          production_date?: string | Date | null;
        }[];
      out[p.id] = details;
      out[String(idx + 1)] = details;
    });
    return out;
  }, [workProcedures, vinRowsByStep]);

  const handleOpenFalconPreview = useCallback(async () => {
    setFalconPreviewOpen(true);
    setFalconPreviewLoading(true);
    setFalconPreviewError(null);
    setFalconSyncSuccessMessage(null);
    setFalconPreviewRows([]);
    setExpandedPreviewRows(new Set());
    setFalconPreviewVinPages({});
    try {
      const wscCodes = formData.wscCodes || [];
      const procedures = workProcedures.map(procedurePayloadForApi);
      const vinByProcedure = getVinByProcedure();
      const vinDetailByProcedure = getVinDetailByProcedure();

      const preview = await api.fieldFixes.previewFalcon({
        wscCodes,
        procedures,
        vinByProcedure,
        vinDetailByProcedure,
      });

      if (preview?.invalid_vins?.length) {
        setFalconPreviewError(`Invalid VINs: ${preview.invalid_vins.slice(0, 5).join(", ")}${preview.invalid_vins.length > 5 ? "..." : ""}`);
      } else if (preview?.unmapped_vins?.length) {
        setFalconPreviewError(
          formatUnmappedVinPreview(preview.unmapped_vin_details, preview.unmapped_vins)
        );
      } else {
        const enrichedRows = enrichFalconPreviewRowsWithVins(
          preview?.preview_rows || [],
          wscCodes,
          workProcedures,
          vinDetailByProcedure,
          countries
        );
        setFalconPreviewRows(enrichedRows);
      }
      if (typeof preview?.falcon_api_configured === "boolean") {
        setFalconApiConfigured(preview.falcon_api_configured);
      }
    } catch (e: any) {
      setFalconPreviewError(e?.message || "Failed to load Falcon preview");
    } finally {
      setFalconPreviewLoading(false);
    }
  }, [formData.wscCodes, workProcedures, getVinByProcedure, getVinDetailByProcedure, countries]);

  const applyFalconSyncFieldFixState = useCallback((syncRes: any) => {
    const firstFf = syncRes?.fieldFixes?.[0];
    if (firstFf?.id) {
      setFormData((prev) => ({ ...prev, id: firstFf.id }));
    }
    if (firstFf?.falcon_field_fix_code) {
      setFalconFieldFixCode(firstFf.falcon_field_fix_code);
      setFormData((prev) => ({ ...prev, falcon_field_fix_code: firstFf.falcon_field_fix_code }));
    }
    if (firstFf) {
      setFalconSyncStatus(firstFf.falcon_sync_status ?? null);
      setFalconSynced(firstFf.falcon_synced ?? null);
    }
    if (typeof syncRes?.falcon_api_configured === "boolean") {
      setFalconApiConfigured(syncRes.falcon_api_configured);
    }
  }, []);

  const resolveFalconSyncFailureMessage = useCallback((syncRes: any): string => {
    const syncRows = syncRes?.falcon_sync?.[0]?.rows;
    if (Array.isArray(syncRows) && syncRows.length) {
      const failedRows = syncRows.filter((r: any) => r?.status === "failed");
      if (failedRows.length) {
        return failedRows
          .map(
            (r: any) =>
              `${r.field_fix_code || r.wsc_code}: ${(r.errors || []).join("; ")}`
          )
          .slice(0, 5)
          .join("; ");
      }
    }
    if (Array.isArray(syncRes?.falcon_errors) && syncRes.falcon_errors.length) {
      return syncRes.falcon_errors.slice(0, 5).join("; ");
    }
    return String(syncRes?.falcon_error || syncRes?.message || "Falcon sync failed");
  }, []);

  const handleConfirmFalconSync = useCallback(async () => {
    setFalconPreviewLoading(true);
    setFalconPreviewError(null);
    setFalconConfirmError(null);
    try {
      const acct = String(formData.mftbcAccountingOrder || "").trim();
      if (!acct) {
        const msg = t("fieldFix.falconAccountingOrderRequired");
        setFalconConfirmError(msg);
        setFalconPreviewError(msg);
        return;
      }

      const wscCodes = formData.wscCodes || [];
      const procedures = workProcedures.map(procedurePayloadForApi);
      const vinByProcedure = getVinByProcedure();
      const vinDetailByProcedure = getVinDetailByProcedure();

      const syncResult = await api.fieldFixes.syncFalconWithResult({
        ...formData,
        wscCodes,
        procedures,
        vinByProcedure,
        vinDetailByProcedure,
        status: "pending_fa_staff",
        partsCost: Number(formData.partsCost) || 0,
        laborCost: Number(formData.laborCost) || 0,
        serviceCost: Number(formData.serviceCost) || 0,
        nonOemPartsCost: Number(formData.nonOemPartsCost) || 0,
        jimuhiCost: formData.jimuhiCost != null ? Number(formData.jimuhiCost) : null,
      });
      const syncRes = syncResult.data;

      if (!syncResult.ok) {
        applyFalconSyncFieldFixState(syncRes);
        const detail = resolveFalconSyncFailureMessage(syncRes);
        setFalconConfirmError(detail);
        setFalconPreviewError(detail);
        toast.error("Falcon sync failed", {
          description:
            syncRes?.fieldFixes?.[0]?.id
              ? `${syncRes?.message || "Field fix saved locally."} ${detail}`
              : detail,
        });
        setDzsConfirmSyncOpen(false);
        return;
      }

      applyFalconSyncFieldFixState(syncRes);

      const partial = syncRes?.falcon_sync?.[0]?.falcon?.status === "partial";
      const successMsg = syncRes?.message || t("fieldFix.falconSyncSuccessHint");
      setFalconSyncSuccessMessage(successMsg);
      toast.success(syncRes?.message || "Field fix synced to Falcon", {
        description: partial
          ? t("fieldFix.falconPartialSyncHint", {
              defaultValue: "Some preview rows failed; see details on the field fix.",
            })
          : undefined,
      });
      setDzsConfirmSyncOpen(false);
    } catch (e: any) {
      const message = e?.message || "Falcon sync failed";
      setFalconConfirmError(message);
      setFalconPreviewError(message);
      toast.error(message);
      setDzsConfirmSyncOpen(false);
    } finally {
      setFalconPreviewLoading(false);
    }
  }, [
    formData,
    workProcedures,
    getVinByProcedure,
    getVinDetailByProcedure,
    t,
    applyFalconSyncFieldFixState,
    resolveFalconSyncFailureMessage,
  ]);


  async function fetchCftList() {
    try {
      const cfts = await api.masterCft.getList();
      setCftList(Array.isArray(cfts) ? cfts : []);
      return cfts;
    } catch (error) {
      console.error("Failed to load CFT list:", error);
      setCftList([]);
      return [];
    }
  }

  useEffect(() => {
    fetchMasterData();
    if (editId) {
      loadFieldFixForEdit(editId);
    } else {
      setFormData({
        ...INITIAL_FORM_DATA,
        fieldFixStartedAt: new Date().toISOString().split("T")[0],
      });
      setParts([{ id: "1", partNumber: "", description: "", quantity: 1, orderType: "FOC", isAlternative: false, sourceOfSupply: "" }]);
      setWorkProcedures([]);
      setVinRowsByStep({});
      setVinUploadMetaByStep({});
      setPartsNotApplicable(false);
      setStep(1);
      setAdditionalDocuments([]);
      setTechnicalDocsFieldFixId(null);
      setVinValidation({ validated: false, invalid: [] });
      setVinListDirty(false);
      setEditInitialStatus(null);
    }
  }, [editId]);

  useEffect(() => {
    const refreshOnFocus = () => {
      void fetchCftList();
    };
    const refreshOnVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchCftList();
      }
    };

    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnVisibility);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnVisibility);
    };
  }, []);

  useEffect(() => {
    if (!editId) {
      setApprovalHistoryEdit([]);
      return;
    }
    api.fieldFixes
      .getApprovalHistory(editId)
      .then((rows) => setApprovalHistoryEdit(Array.isArray(rows) ? rows : []))
      .catch(() => setApprovalHistoryEdit([]));
  }, [editId]);

  /** Match backend direct re-release: prefer latest return among QM steps 1–4 when any exist. */
  const returnedByRoleFromHistory = useMemo(() => {
    const returned = [...approvalHistoryEdit].filter(
      (h) => String(h.action || "").toLowerCase() === "returned"
    );
    if (returned.length === 0) return null;
    const qm = returned.filter((h) => {
      const s = Number(h.step);
      return Number.isFinite(s) && s >= 1 && s <= 4;
    });
    const pool = qm.length > 0 ? qm : returned;
    const ret = pool.sort(
      (a, b) => new Date(b.acted_at).getTime() - new Date(a.acted_at).getTime()
    )[0];
    return ret?.role?.trim() || null;
  }, [approvalHistoryEdit]);

  const showDirectReturnOnFinalStep = useMemo(
    () =>
      Boolean(editId) &&
      (editInitialStatus === "returned_to_creator" || editInitialStatus === "returned"),
    [editId, editInitialStatus],
  );

  const hasReturnInHistory = useMemo(
    () => approvalHistoryEdit.some((h) => String(h.action || "").toLowerCase() === "returned"),
    [approvalHistoryEdit],
  );

  /** Shorter label for CS Approver returns on the release button. */
  const directReturnDisplayName = useMemo(() => {
    const raw = returnedByRoleFromHistory?.trim();
    if (!raw) return "returner";
    if (raw.toUpperCase() === "CS APPROVER") return "CS Approver";
    return raw;
  }, [returnedByRoleFromHistory]);

  const loadFieldFixForEdit = async (id: string) => {
    setLoadingData(true);
    beginApiRequest();
    try {
      const db = await api.fieldFixes.getById(id);
      if (db) {
        const fmtDate = (v: string | null | undefined) => {
          if (!v) return "";
          try { return new Date(v).toISOString().split("T")[0]; } catch { return ""; }
        };

        const scopeCat =
          (db as DBFieldFix).vehicle_scope_category ||
          (db as DBFieldFix).vehicle_model_category ||
          "Truck";

        setFalconFieldFixCode(db.falcon_field_fix_code || null);
        setFalconSyncStatus(db.falcon_sync_status ?? null);
        setFalconSynced(db.falcon_synced ?? null);

        setFormData({
          id: db.id,
          name: db.name,
          campaignType: campaignTypeToUi(db.campaign_type),
          severity: db.severity,
          cftNumber: db.cft_number || "",
          ffQmCodeNumber: db.ff_qm_code_number || "",
          cftTeam: db.cft_type || "",
          partsCost: Number(db.planned_oem_parts_cost) || 0,
          laborCost: Number(db.planned_labour_cost) || 0,
          nonOemPartsCost: Number(db.planned_non_oem_cost) || 0,
          serviceCost: Number(db.planned_services_cost) || 0,
          jimuhiCost:
            db.planned_jimuhi_cost != null ? Number(db.planned_jimuhi_cost) : null,
          budgetAllocated: Number(db.budget_allocated) || 0,
          description: db.work_description || "",
          qmReleaseDate: fmtDate(db.qm_release_date),
          targetEndDate: fmtDate(db.target_end_date),
          fieldFixStartedAt: fmtDate(db.created_at),
          vehicleCategory: (scopeCat === "Bus" ? "Bus" : "Truck") as "Truck" | "Bus",
          vehicleModelId: db.vehicle_model_id,
          aggregateId: db.aggregate_id,
          subAggregateId: db.sub_aggregate_id,
          wscCode: db.wsc_code || "",
          kitPartNumber: db.kit_part_number || "",
          mftbcAccountingOrder: db.mftbc_accounting_order || "",
          regionId: db.region_id,
          pqrTrpNumber: db.pqr_trp_number || "",
          manufacturerKey: db.manufacturer_key || "",
          laborHours: Number(db.labor_hours) || 0,
          workSummary: db.work_summary || "",
          totalVINs: db.total_vins || 0,
          remarks: db.remarks || "",
          currency: "USD",
          treatmentOfParts: (db as DBFieldFix).treatment_of_parts || "",
        });

        try {
          const savedParts = await api.parts.getByFieldFix(String(db.id));
          const groups = groupPartsIntoKitGroups(Array.isArray(savedParts) ? savedParts : []);
          let kitParts: KitPart[] = groups.map((g, i) => ({
            id: g.kit.id || String(Date.now() + i),
            orderType: (g.kit.order_type as "FOC" | "Billable") || "FOC",
            kitPartNumber: g.kit.part_number,
            descriptionEN: g.kit.description || "",
            descriptionJAP: (g.kit as { description_jap?: string | null }).description_jap || "",
            sourceOfSupply: g.kit.source_of_supply || "",
            noOfUnits: g.kit.quantity_per_vin || 1,
            childParts: g.children.map((c, j) => ({
              id: c.id || String(Date.now() + i * 100 + j),
              partNumber: c.part_number,
              description: c.description || "",
              quantity: c.quantity_per_vin || 1,
            })),
            isExpanded: false,
            isManual: false,
          }));
          const cftKey = String(db.cft_number || "").trim();
          if (cftKey) {
            try {
              const master = await api.masterCft.getByCftNumber(cftKey);
              if (master) {
                lastMasterForCftRef.current = master;
                const fromMaster = parseKitPartsFromMaster(master);
                kitParts = mergeKitPartsDescriptionsFromMaster(kitParts, fromMaster);
              }
            } catch {
              /* optional */
            }
          }
          setFormData((prev) => ({ ...prev, kitParts }));
          kitsHydratedFromDbRef.current = kitParts.length > 0;
        } catch {
          kitsHydratedFromDbRef.current = false;
        }

        const procedures = db.procedures && Array.isArray(db.procedures) ? db.procedures.map((p: any) => normalizeLoadedProcedure(p)) : [];
        if (procedures.length > 0) {
          setWorkProcedures(procedures);
        }

        const vinRowsByStepNext: Record<string, any[]> = {};
        procedures.forEach((p) => {
          vinRowsByStepNext[`step-${p.id}`] = [];
        });

        const byStep = new Map<number, any[]>();
        if (db.vins && Array.isArray(db.vins)) {
          (db.vins as any[]).forEach((v, i) => {
            const sn = v.step_number != null ? Number(v.step_number) : 1;
            const key = Number.isFinite(sn) && sn >= 1 ? sn : 1;
            if (!byStep.has(key)) byStep.set(key, []);
            byStep.get(key)!.push(mapFieldFixVinToStepRow(v as Record<string, unknown>, i));
          });
        }
        procedures.forEach((p, idx) => {
          const sn = idx + 1;
          vinRowsByStepNext[`step-${p.id}`] = byStep.get(sn) || [];
        });
        setVinRowsByStep(vinRowsByStepNext);

        const vs = (db as DBFieldFix).vin_validation_state as
          | { validated?: boolean; invalid?: string[]; summary?: VinValidationSummary; validatedAt?: string }
          | null
          | undefined;
        if (vs && typeof vs === "object" && vs.validated) {
          setVinValidation({
            validated: !!vs.validated,
            invalid: Array.isArray(vs.invalid) ? vs.invalid : [],
            summary: vs.summary,
            validatedAt: typeof vs.validatedAt === "string" ? vs.validatedAt : undefined,
          });
        } else {
          setVinValidation({ validated: false, invalid: [] });
        }
        setVinListDirty(false);

        try {
          const docs = await api.fieldFixes.listDocuments(id);
          const meta: Record<string, UploadedVinMeta> = {};
          (docs as FieldFixDocument[]).forEach((d) => {
            const m = /^vin_upload_step_(\d+)$/.exec(d.document_type);
            if (!m) return;
            const stepIdx = parseInt(m[1], 10);
            const proc = procedures[stepIdx - 1];
            if (proc) {
              meta[`step-${proc.id}`] = {
                name: d.file_name,
                size: d.file_size || 0,
                serverUploaded: true,
              };
            }
          });
          setVinUploadMetaByStep(meta);
        } catch {
          /* optional */
        }

        setEditInitialStatus(db.status);
        const loadedCft = String(db.cft_number || "").trim() || null;
        editHydratedCftRef.current = loadedCft;
        lastHydratedCftRef.current = null;
      }
    } catch (error) {
      console.error("Error loading field fix for edit:", error);
    } finally {
      endApiRequest();
      setLoadingData(false);
    }
  };





  // Update laborHours and workSummary automatically when procedures change
  useEffect(() => {
    const primaryProcs = workProcedures;
    const totalLabor = primaryProcs.reduce((sum: number, p: WorkProcedure) => sum + (p.laborTime || 0), 0);
    const summary = primaryProcs
      .map((p: WorkProcedure) => p.description.trim())
      .filter(Boolean)
      .join("\n");

    setFormData((prev: any) => ({
      ...prev,
      laborHours: totalLabor,
      workSummary: summary.length > 500 ? summary.substring(0, 497) + "..." : summary,
    }));
  }, [workProcedures]);

  // Anchor "started" date for new field fixes (edit mode sets this from DB created_at in loadFieldFixForEdit)
  useEffect(() => {
    if (editId) return;
    if (loadingData) return;
    setFormData((prev: Partial<FieldFixFormData>) => {
      if (prev.fieldFixStartedAt) return prev;
      return {
        ...prev,
        fieldFixStartedAt: new Date().toISOString().split("T")[0],
      };
    });
  }, [editId, loadingData]);

  useEffect(() => {
    if (formData.fieldFixStartedAt && formData.campaignType && !formData.targetDateOverridden) {
      const startDate = new Date(formData.fieldFixStartedAt);
      const years = formData.campaignType === "Recall" ? 1 : 3;
      const targetDate = new Date(startDate);
      targetDate.setFullYear(targetDate.getFullYear() + years);
      setFormData((prev: Partial<FieldFixFormData>) => ({
        ...prev,
        targetEndDate: targetDate.toISOString().split("T")[0],
      }));
    }
  }, [formData.fieldFixStartedAt, formData.campaignType, formData.targetDateOverridden]);



  useEffect(() => {
    if (formData.name && formData.name.length > 3) {
      const timer = setTimeout(async () => {
        try {
          await api.fieldFixes.checkNameExists(formData.name || "");
        } catch (error) {
          console.error("Duplicate check failed:", error);
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [formData.name]);

  useEffect(() => {
    if (formData.aggregateId) {
      fetchSubAggregates(formData.aggregateId);
    }
  }, [formData.aggregateId]);

  /** Bucket-aware WSC subtext (Code Gen parity); Others country list only after VIN upload. */
  const enrichWscDisplay = useCallback(
    (wscCodesArr: WscCode[], master: { country_ids?: string[] | null; wsc_codes?: unknown }) =>
      enrichWscCodesForDisplay(wscCodesArr, master, {
        countries,
        displayWscBuckets,
        vinRows,
      }) as WscCode[],
    [countries, displayWscBuckets, vinRows],
  );

  const parseKitPartsFromMaster = useCallback(
    (master: { parts_json?: unknown }) => {
      const rawParts: KitPart[] = master.parts_json
        ? typeof master.parts_json === "string"
          ? JSON.parse(master.parts_json)
          : (master.parts_json as KitPart[])
        : [];

      return (Array.isArray(rawParts) ? rawParts : []).map((p: any, idx: number) => {
        const normalized = normalizeKitPartFromStorage(p) as any;
        const displayEn = getKitPartDisplayDescription(p, materialDescriptions);
        const displayJa = getKitPartDisplayJapanese(p, materialDescriptions);

        const descriptionEN = String(normalized.descriptionEN || (displayEn === "—" ? "" : displayEn)).trim();
        const descriptionJAP = String(normalized.descriptionJAP || displayJa).trim();

        const childParts: ChildPart[] = (Array.isArray(normalized.childParts) ? normalized.childParts : []).map(
          (c: any, childIdx: number) => {
            const direct =
              c && typeof c === "object" ? (c.description ?? c.descriptionEN ?? c.description_en ?? "") : "";
            const fallback = getKitPartDisplayDescription(c, materialDescriptions);
            const resolved = String(direct).trim() || String(fallback === "—" ? "" : fallback).trim();
            return {
              ...c,
              id: c?.id || String(Date.now() + idx * 100 + childIdx),
              description: resolved,
            } as ChildPart;
          },
        );

        return {
          ...normalized,
          id: normalized.id || String(Date.now() + idx),
          descriptionEN,
          descriptionJAP,
          childParts,
        } as KitPart;
      });
    },
    [materialDescriptions],
  );

  useEffect(() => {
    const cftKey = String(formData.cftNumber || "").trim();
    if (!cftKey) {
      lastHydratedCftRef.current = null;
      return;
    }

    const fetchMasterDataForCft = async () => {
      setIsFetchingCft(true);
      try {
        const master = await api.masterCft.getByCftNumber(cftKey);
        if (!master) return;

        const wscCodesArr: WscCode[] = master.wsc_codes
          ? typeof master.wsc_codes === "string"
            ? JSON.parse(master.wsc_codes)
            : master.wsc_codes
          : [];
        lastMasterForCftRef.current = master;
        const enrichedWscCodes = enrichWscDisplay(
          Array.isArray(wscCodesArr) ? wscCodesArr : [],
          master,
        );
        const partsArr = parseKitPartsFromMaster(master);
        const model = vehicleModels.find((m: VehicleModel) => m.id === master.vehicle_model_id);

        const preserveDbKits =
          kitsHydratedFromDbRef.current &&
          Boolean(editId) &&
          editHydratedCftRef.current === cftKey;

        const returningToLoadedCft =
          preserveDbKits &&
          lastHydratedCftRef.current != null &&
          lastHydratedCftRef.current !== cftKey;

        let dbKitParts: KitPart[] | null = null;
        if (returningToLoadedCft && editId) {
          try {
            const savedParts = await api.parts.getByFieldFix(String(editId));
            const groups = groupPartsIntoKitGroups(Array.isArray(savedParts) ? savedParts : []);
            dbKitParts = groups.map((g, i) => ({
              id: g.kit.id || String(Date.now() + i),
              orderType: (g.kit.order_type as "FOC" | "Billable") || "FOC",
              kitPartNumber: g.kit.part_number,
              descriptionEN: g.kit.description || "",
              descriptionJAP: (g.kit as { description_jap?: string | null }).description_jap || "",
              sourceOfSupply: g.kit.source_of_supply || "",
              noOfUnits: g.kit.quantity_per_vin || 1,
              childParts: g.children.map((c, j) => ({
                id: c.id || String(Date.now() + i * 100 + j),
                partNumber: c.part_number,
                description: c.description || "",
                quantity: c.quantity_per_vin || 1,
              })),
              isExpanded: false,
              isManual: false,
            }));
            dbKitParts = mergeKitPartsDescriptionsFromMaster(dbKitParts, partsArr);
          } catch {
            dbKitParts = null;
          }
        }

        setFormData((prev: Partial<FieldFixFormData>) => {
          const safeFields = {
            wscCode: master.wsc_code || enrichedWscCodes[0]?.wsc_code || "",
            wscCodes: enrichedWscCodes,
            mftbcAccountingOrder: master.mftbc_accounting_order ?? prev.mftbcAccountingOrder,
            regionId: master.region_id ?? prev.regionId,
            vehicleModelId: master.vehicle_model_id ?? prev.vehicleModelId,
            vehicleCategory: model?.category || prev.vehicleCategory,
            budgetAllocated: master.budget_allocated ?? prev.budgetAllocated,
          };

          if (preserveDbKits) {
            if (dbKitParts && dbKitParts.length > 0) {
              return {
                ...prev,
                ...safeFields,
                kitParts: dbKitParts,
                kitPartNumber: dbKitParts[0]?.kitPartNumber || prev.kitPartNumber,
              };
            }
            return { ...prev, ...safeFields };
          }

          return {
            ...prev,
            ...safeFields,
            kitPartNumber: master.kit_part_number || partsArr[0]?.kitPartNumber || "",
            kitParts: [...partsArr, ...(prev.kitParts?.filter((p: KitPart) => p.isManual) || [])],
          };
        });

        lastHydratedCftRef.current = cftKey;

        setWorkProcedures((prev) =>
          prev.length > 0 ? prev : [{ id: String(Date.now()), description: "", laborTime: 0, partNumbers: [] }],
        );
      } catch {
        console.log("No master data for this CFT yet");
      } finally {
        setIsFetchingCft(false);
      }
    };

    const timer = setTimeout(fetchMasterDataForCft, 100);
    return () => clearTimeout(timer);
  }, [formData.cftNumber, vehicleModels, enrichWscDisplay, parseKitPartsFromMaster, editId]);

  /** When material master loads after CFT kits, re-merge master ids/text then fill empty descriptions. */
  useEffect(() => {
    if (!materialDescriptions.length || !formData.kitParts?.length) return;
    const master = lastMasterForCftRef.current;
    const cftKey = String(formData.cftNumber || "").trim();

    setFormData((prev) => {
      let kitParts = prev.kitParts || [];
      let changed = false;
      if (master && cftKey) {
        const fromMaster = parseKitPartsFromMaster(master);
        const merged = mergeKitPartsDescriptionsFromMaster(kitParts, fromMaster);
        if (JSON.stringify(merged) !== JSON.stringify(kitParts)) changed = true;
        kitParts = merged;
      }

      const nextKitParts = kitParts.map((kp) => {
        const displayEn = getKitPartDisplayDescription(
          kp as unknown as Record<string, unknown>,
          materialDescriptions,
        );
        const displayJa = getKitPartDisplayJapanese(
          kp as unknown as Record<string, unknown>,
          materialDescriptions,
        );
        const descriptionEN =
          String(kp.descriptionEN || "").trim() ||
          (displayEn === "—" ? "" : displayEn);
        const descriptionJAP =
          String(kp.descriptionJAP || "").trim() || displayJa;
        const childParts = (kp.childParts || []).map((child) => {
          const cd = getKitPartDisplayDescription(
            child as unknown as Record<string, unknown>,
            materialDescriptions,
          );
          const description =
            String(child.description || "").trim() || (cd === "—" ? "" : cd);
          if (description !== (child.description || "")) changed = true;
          return { ...child, description };
        });
        if (
          descriptionEN !== (kp.descriptionEN || "") ||
          descriptionJAP !== (kp.descriptionJAP || "")
        ) {
          changed = true;
        }
        return { ...kp, descriptionEN, descriptionJAP, childParts };
      });
      if (!changed) return prev;
      return { ...prev, kitParts: nextKitParts };
    });
  }, [materialDescriptions, formData.cftNumber, parseKitPartsFromMaster]);

  /** Re-enrich WSC subtext when countries/buckets load after CFT hydration (no kit overwrite). */
  useEffect(() => {
    const cftKey = String(formData.cftNumber || "").trim();
    if (!cftKey || !formData.wscCodes?.length || countries.length === 0 || displayWscBuckets.length === 0) {
      return;
    }
    if (lastHydratedCftRef.current !== cftKey) return;

    void (async () => {
      try {
        const master = await api.masterCft.getByCftNumber(cftKey);
        if (!master?.wsc_codes) return;
        lastMasterForCftRef.current = master;
        const wscCodesArr: WscCode[] =
          typeof master.wsc_codes === "string" ? JSON.parse(master.wsc_codes) : master.wsc_codes;
        const enriched = enrichWscDisplay(Array.isArray(wscCodesArr) ? wscCodesArr : [], master);
        setFormData((prev) => ({ ...prev, wscCodes: enriched }));
      } catch {
        /* optional */
      }
    })();
  }, [countries, displayWscBuckets, formData.cftNumber, enrichWscDisplay]);

  /** Recompute WSC subtext when VIN list changes (Others country list after upload). */
  useEffect(() => {
    const cftKey = String(formData.cftNumber || "").trim();
    const master = lastMasterForCftRef.current;
    if (!cftKey || !master?.wsc_codes || countries.length === 0 || displayWscBuckets.length === 0) {
      return;
    }
    if (lastHydratedCftRef.current !== cftKey) return;

    const wscCodesArr: WscCode[] =
      typeof master.wsc_codes === "string" ? JSON.parse(master.wsc_codes) : (master.wsc_codes as WscCode[]);
    if (!Array.isArray(wscCodesArr) || wscCodesArr.length === 0) return;

    const enriched = enrichWscDisplay(wscCodesArr, master);
    setFormData((prev) => {
      const prevSub = (prev.wscCodes || []).map((w) => w.subtext).join("|");
      const nextSub = enriched.map((w) => w.subtext).join("|");
      if (prevSub === nextSub) return prev;
      return { ...prev, wscCodes: enriched };
    });
  }, [vinRows, countries, displayWscBuckets, formData.cftNumber, enrichWscDisplay]);

  // Sync parts state whenever kitParts changes (resolve descriptions for save)
  useEffect(() => {
    if (formData.kitParts && formData.kitParts.length > 0) {
      const flatParts: Part[] = formData.kitParts.flatMap((kitPart: KitPart, kitIndex: number) => {
        const kitDescription =
          String(kitPart.descriptionEN || "").trim() ||
          resolvePersistedPartDescription(kitPart.kitPartNumber, kitPart.descriptionEN);
        const mainPart: Part = {
          id: kitPart.id || String(Date.now() + kitIndex),
          partNumber: kitPart.kitPartNumber || "",
          description: kitDescription,
          descriptionJAP: kitPart.descriptionJAP || "",
          quantity: kitPart.noOfUnits || 1,
          orderType: kitPart.orderType || "FOC",
          isAlternative: false,
          sourceOfSupply: kitPart.sourceOfSupply || "",
        };

        const childParts: Part[] = (kitPart.childParts || []).map((child: ChildPart, childIndex: number) => ({
          id: child.id || String(Date.now() + kitIndex * 100 + childIndex),
          partNumber: child.partNumber || "",
          description:
            String(child.description || "").trim() ||
            resolvePersistedPartDescription(child.partNumber, child.description),
          descriptionJAP: "",
          quantity: child.quantity || 1,
          orderType: "FOC" as const,
          isAlternative: true,
          sourceOfSupply: "",
        }));

        return [mainPart, ...childParts];
      });

      setParts(flatParts.length > 0 ? flatParts : [{ id: "1", partNumber: "", description: "", quantity: 1, orderType: "FOC", isAlternative: false, sourceOfSupply: "" }]);
      setPartsNotApplicable(false);
    }
  }, [formData.kitParts, resolvePersistedPartDescription]);

  const [isAddPartOpen, setIsAddPartOpen] = useState(false);
  const [newPart, setNewPart] = useState<Partial<KitPart>>({
    kitPartNumber: "",
    descriptionEN: "",
    noOfUnits: 1,
    orderType: "FOC",
    sourceOfSupply: "Local"
  });

  const handleAddPart = () => {
    if (!newPart.kitPartNumber || !newPart.descriptionEN) return;

    const manualPart: KitPart = {
      id: `manual-${Date.now()}`,
      kitPartNumber: newPart.kitPartNumber,
      descriptionEN: newPart.descriptionEN,
      descriptionJAP: "",
      noOfUnits: newPart.noOfUnits || 1,
      orderType: newPart.orderType || "FOC",
      sourceOfSupply: newPart.sourceOfSupply || "Local",
      childParts: [],
      isExpanded: false,
      isManual: true,
    };

    setFormData((prev: Partial<FieldFixFormData>) => ({
      ...prev,
      kitParts: [...(prev.kitParts || []), manualPart],
    }));

    setIsAddPartOpen(false);
    setNewPart({
      kitPartNumber: "",
      descriptionEN: "",
      noOfUnits: 1,
      orderType: "FOC",
      sourceOfSupply: "Local"
    });
  };

  const deleteManualPart = (index: number) => {
    setFormData((prev: Partial<FieldFixFormData>) => {
      const updated = [...(prev.kitParts || [])];
      updated.splice(index, 1);
      return { ...prev, kitParts: updated };
    });
  };

  const handleVinFileUploadForStep = (e: ChangeEvent<HTMLInputElement>, stepId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: "binary" });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];

      const extractedVins: any[] = [];

      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "", raw: false });
      const first = jsonRows[0];
      const headerKeys = first ? Object.keys(first) : [];
      const hasVinColumn = headerKeys.some((h) => h.trim().toLowerCase() === "vin");

      if (hasVinColumn && jsonRows.length > 0) {
        jsonRows.forEach((raw, i) => {
          const std = normalizeToStandardVinRow(raw);
          const vin = String(std.vin || "")
            .trim()
            .toUpperCase();
          if (!vin || vin === "—" || vin === "VIN") return;
          const prod = productionDateRawFromRow(raw);
          extractedVins.push({
            id: String(Date.now() + i),
            vin,
            type: std.type !== "—" ? std.type : "FUSO",
            production_date: prod || "Unknown",
            country: std.country !== "—" ? std.country : "Unknown",
          });
        });
      } else {
        const data = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as unknown[][];
        data.forEach((row: unknown[], i: number) => {
          const raw = row?.[0];
          if (raw === undefined || raw === null || raw === "") return;
          const vin = String(raw).trim().toUpperCase();
          if (!vin || vin === "VIN") return;
          extractedVins.push({
            id: String(Date.now() + i),
            vin,
            country: "Unknown",
            type: "FUSO",
            production_date: "Unknown",
          });
        });
      }

      const stepKey = `step-${stepId}`;
      setVinUploadMetaByStep((prev) => ({
        ...prev,
        [stepKey]: { name: file.name, size: file.size },
      }));
      setVinRowsByStep((prev: Record<string, any[]>) => ({
        ...prev,
        [stepKey]: extractedVins,
      }));
      setVinListDirty(true);

      const ffId = effectiveFieldFixId;
      const stepNo = workProcedures.findIndex((p) => p.id === stepId) + 1;
      if (ffId && stepNo > 0) {
        void (async () => {
          try {
            const res = await api.fieldFixes.uploadVinFileForStep(ffId, stepNo, file);
            setVinUploadMetaByStep((prev) => ({
              ...prev,
              [stepKey]: {
                name: res?.document?.file_name || file.name,
                size: res?.document?.file_size ?? file.size,
                serverUploaded: true,
              },
            }));
          } catch (uploadErr: unknown) {
            console.error(uploadErr);
            const msg = uploadErr instanceof Error ? uploadErr.message : "Could not upload VIN file to storage.";
            toast.error(msg);
          }
        })();
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleProcedureChange = (id: string, field: keyof WorkProcedure, value: string | number | string[]) => {
    setWorkProcedures((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    );
  };

  const addProcedure = () => {
    const newProc: WorkProcedure = {
      id: String(Date.now()),
      description: "",
      laborTime: 0,
      partNumbers: [],
    };
    setWorkProcedures((prev) => [...prev, newProc]);
  };

  const removeProcedure = (id: string) => {
    setVinListDirty(true);
    setWorkProcedures((prev) => prev.filter((p) => p.id !== id));
    setVinRowsByStep((prev) => {
      const next = { ...prev };
      delete next[`step-${id}`];
      return next;
    });
    setVinUploadMetaByStep((prev) => {
      const next = { ...prev };
      delete next[`step-${id}`];
      return next;
    });
  };

  async function fetchMasterData() {
    setLoadingData(true);
    beginApiRequest();
    try {
      const regionsData = await api.master.getRegions();
      setRegions(regionsData);

      const countriesData = await api.master.getCountries();
      setCountries(countriesData);

      try {
        const bucketRows = await api.master.getWscMarketBuckets();
        setDisplayWscBuckets(mergeWscBucketsFromApi(Array.isArray(bucketRows) ? bucketRows : []));
      } catch {
        setDisplayWscBuckets(mergeWscBucketsFromApi([]));
      }

      const modelsData = await api.master.getVehicleModels();
      setVehicleModels(modelsData);

      const aggregatesData = await api.master.getAggregates();
      setAggregates(aggregatesData);
    } catch (error) {
      console.error("Failed to load form data:", error);
    } finally {
      await fetchCftList();
      endApiRequest();
      setLoadingData(false);
    }
  }

  async function fetchSubAggregates(aggregateId: string) {
    try {
      const data = await api.master.getSubAggregates(aggregateId);
      setSubAggregates(data);
    } catch (error) {
      console.error("Error fetching sub-aggregates:", error);
    }
  }


  async function handleSubmit(
    asDraft: boolean,
    options?: { directToReturner?: boolean; /** Persist without navigating away (e.g. before document preview). */ silent?: boolean },
  ) {
    const directToReturner = Boolean(options?.directToReturner);
    const silent = Boolean(options?.silent);
    if (directToReturner) {
      if (!editId || (editInitialStatus !== "returned_to_creator" && editInitialStatus !== "returned")) {
        toast.error(i18n.t("fieldFix.toastDirectReleaseOnlyReturned"));
        return;
      }
      if (!hasReturnInHistory) {
        toast.error(i18n.t("fieldFix.toastNoReturnUseApproval"));
        return;
      }
    }

    try {
      if (!silent) {
        setFinalSubmitBusy(true);
      }

      if (!asDraft && !directToReturner) {
        try {
          const profileSig = await api.signatures.getMyProfile();
          if (!profileSig) {
            toast.error(t("signatures.missingProfileSubmit"));
            return false;
          }
        } catch {
          toast.error(t("signatures.missingProfileSubmit"));
          return false;
        }
      }

      const wscCodes = formData.wscCodes || [];
      const procedures = workProcedures.map(procedurePayloadForApi);
      const vinByProcedure = getVinByProcedure();
      const vinDetailByProcedure = getVinDetailByProcedure();

      let submitStatus: string;
      if (asDraft) {
        submitStatus = "draft";
      } else if (directToReturner) {
        submitStatus = editInitialStatus as string;
      } else {
        submitStatus = "pending_fa_staff";
      }

      const payload: any = {
        ...formData,
        wscCodes,
        procedures,
        vinByProcedure,
        vinDetailByProcedure,
        campaign_type: campaignTypeToDb(formData.campaignType),
        severity: formData.severity as any,
        region_id: formData.regionId || null,
        vehicle_model_id: formData.vehicleModelId || null,
        aggregate_id: formData.aggregateId || null,
        sub_aggregate_id: formData.subAggregateId || null,
        budget_allocated: Number(formData.budgetAllocated) || 0,
        labor_hours: Number(formData.laborHours) || 0,
        parts_not_applicable: !!partsNotApplicable,
        cft_number: formData.cftNumber || null,
        cft_type: formData.cftTeam || null,
        work_summary: formData.workSummary || null,
        work_description: formData.description || null,
        remarks: formData.remarks || null,
        kit_part_number: formData.kitPartNumber || null,
        mftbc_accounting_order: formData.mftbcAccountingOrder || null,
        pqr_trp_number: formData.pqrTrpNumber || null,
        manufacturer_key: (formData.manufacturerKey || "").trim() || null,
        ff_qm_code_number: formData.ffQmCodeNumber || null,
        qm_release_date: formData.qmReleaseDate || null,
        target_end_date: formData.targetEndDate || null,
        partsCost: Number(formData.partsCost) || 0,
        laborCost: Number(formData.laborCost) || 0,
        serviceCost: Number(formData.serviceCost) || 0,
        nonOemPartsCost: Number(formData.nonOemPartsCost) || 0,
        jimuhiCost: formData.jimuhiCost != null ? Number(formData.jimuhiCost) : null,
        vehicle_scope_category: formData.vehicleCategory || null,
        treatment_of_parts: formData.treatmentOfParts?.trim() || null,
        ...(vinValidation.validated
          ? {
              vin_validation_state: {
                validated: vinValidation.validated,
                invalid: vinValidation.invalid,
                summary: vinValidation.summary,
                validatedAt: vinValidation.validatedAt || new Date().toISOString(),
              },
            }
          : {}),
      };

      /** Omit status on direct re-release: bulk update would set `returned_to_creator` right before `re-release` (noisy; COALESCE keeps current status until re-release runs). */
      if (asDraft || !directToReturner) {
        payload.status = submitStatus;
      }

      const bulkResult = await api.fieldFixes.createBulk(payload);
      const createdFieldFixes = bulkResult?.fieldFixes || [];
      let firstInsertedData = createdFieldFixes[0];
      if (firstInsertedData?.id) {
        setFormData((prev) => ({ ...prev, id: firstInsertedData.id }));
      }

      if (!asDraft && directToReturner && firstInsertedData?.id) {
        firstInsertedData = await api.fieldFixes.reRelease(firstInsertedData.id, { mode: "direct" });
        const released = firstInsertedData as DBFieldFix;
        const raw = released?.status;
        const nextStatus =
          typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
        if (nextStatus) {
          setEditInitialStatus(nextStatus);
        } else if (editId) {
          await loadFieldFixForEdit(editId);
        }
        try {
          const hist = await api.fieldFixes.getApprovalHistory(firstInsertedData.id);
          const rows = Array.isArray(hist) ? hist : [];
          setApprovalHistoryEdit(rows);
        } catch {
          /* ignore */
        }
        toast.success(
          `Released directly to ${directReturnDisplayName === "returner" ? "the group that returned this fix" : directReturnDisplayName}.`,
        );
      }

      if (!partsNotApplicable && parts.length > 0 && createdFieldFixes.length > 0) {
        const validParts = parts.filter((p: Part) => p.partNumber);
        if (validParts.length > 0) {
          await Promise.all(
            createdFieldFixes.map((ff: any) =>
              api.parts.replaceForFieldFix(
                ff.id,
                validParts.map((p: Part) => ({
                  part_number: p.partNumber,
                  description: p.description,
                  description_jap: p.descriptionJAP || null,
                  quantity_per_vin: p.quantity,
                  order_type: p.orderType as any,
                  is_alternative: p.isAlternative,
                  source_of_supply: p.sourceOfSupply,
                }))
              )
            )
          );
        }
      }

      // Upload QM additional documents to blob + DB. Persisted on BOTH
      // Save-as-Draft AND Release-for-Approval so QM uploads are never lost.
      // Stored as document_type='qm_additional' (region_id NULL) so they
      // cascade to CS-HQ, CS Approver, and RO views.
      if (additionalDocuments.length > 0 && createdFieldFixes.length > 0) {
        try {
          for (const ff of createdFieldFixes) {
            await api.fieldFixes.uploadAdditionalDocuments(ff.id, additionalDocuments, {
              kind: "qm_additional",
            });
          }
          toast.success(i18n.t("fieldFix.toastTechDocsSaved"));
          setTechnicalDocsFieldFixId(String(createdFieldFixes[0].id));
        } catch (uploadErr: unknown) {
          console.error(uploadErr);
          const msg = uploadErr instanceof Error ? uploadErr.message : "Failed to upload technical documents";
          toast.error(msg);
          setTechnicalDocsFieldFixId(null);
        }
      } else {
        setTechnicalDocsFieldFixId(null);
      }

      const newFieldFix: FieldFix = {
        id: firstInsertedData?.id || String(Date.now()),
        name: formData.name || "",
        campaignType: (formData.campaignType as "Service" | "Recall" | "Fix Before Registration") || "Service",
        severity: (formData.severity as "Low" | "Medium" | "High") || "Medium",
        qmCode: "",
        cftNumber: formData.cftNumber || "",
        budgetAllocated: formData.budgetAllocated || 0,
        workDescription: formData.description || "",
        qmReleaseDate: formData.qmReleaseDate || "",
        targetDate: formData.targetEndDate || "",
        vehicleCategory: formData.vehicleCategory || "Truck",
        vehicleModelId: formData.vehicleModelId || undefined,
        aggregateId: formData.aggregateId || undefined,
        subAggregateId: formData.subAggregateId || undefined,
        aggregate: getSelectedAggregateName(),
        subAggregate: getSelectedSubAggregateName(),
        wscCode: firstInsertedData?.wsc_code || formData.wscCode || "",
        kitPartNumber: formData.kitPartNumber || "",
        mftbcAccountingOrder: formData.mftbcAccountingOrder || "",
        regionId: formData.regionId || undefined,
        pqrTrpNumber: formData.pqrTrpNumber || "",
        laborHours: formData.laborHours || 0,
        workSummary: formData.workSummary || "",
        totalVINs: formData.totalVINs || 0,
        completedVINs: 0,
        remarks: formData.remarks || "",
        partsNotApplicable: !!partsNotApplicable,
        partsProgress: 0,
        claimSubmission: 0,
        version: "1.0",
        status: asDraft ? "draft" : (firstInsertedData?.status || "pending_fa_staff"),
      };

      if (!silent) {
        onSave(newFieldFix);
      }
      return firstInsertedData?.id ? String(firstInsertedData.id) : null;
    } catch (error) {
      console.error("Error creating field fix:", error);
      const msg =
        error instanceof Error ? error.message : "Failed to create or release field fix. Please try again.";
      toast.error(msg);
      return null;
    } finally {
      if (!silent) {
        setFinalSubmitBusy(false);
      }
    }
  }

  const hasDraftableChanges = useMemo(() => {
    if (editId) return true;

    const hasNonDefaultParts =
      parts.length > 1 ||
      (parts.length === 1 &&
        ((parts[0]?.partNumber || "").trim() !== "" ||
          (parts[0]?.description || "").trim() !== "" ||
          Number(parts[0]?.quantity || 1) !== 1));

    const hasText =
      Boolean((formData.name || "").trim()) ||
      Boolean((formData.cftNumber || "").trim()) ||
      Boolean((formData.description || "").trim()) ||
      Boolean((formData.workSummary || "").trim()) ||
      Boolean((formData.remarks || "").trim()) ||
      Boolean((formData.ffQmCodeNumber || "").trim()) ||
      Boolean((formData.pqrTrpNumber || "").trim()) ||
      Boolean((formData.mftbcAccountingOrder || "").trim()) ||
      Boolean((formData.kitPartNumber || "").trim());

    return (
      hasText ||
      hasNonDefaultParts ||
      workProcedures.length > 0 ||
      Object.keys(vinRowsByStep).length > 0 ||
      additionalDocuments.length > 0 ||
      (formData.kitParts || []).length > 0
    );
  }, [editId, formData, parts, workProcedures.length, vinRowsByStep, additionalDocuments.length]);

  const requestClose = useCallback(() => {
    if (finalSubmitBusy || closePromptBusy) return;
    if (!hasDraftableChanges) {
      onCancel();
      return;
    }
    setClosePromptOpen(true);
  }, [closePromptBusy, finalSubmitBusy, hasDraftableChanges, onCancel]);

  const handleDiscardAndClose = useCallback(() => {
    setClosePromptOpen(false);
    onCancel();
  }, [onCancel]);

  const handleSaveDraftAndClose = useCallback(async () => {
    setClosePromptBusy(true);
    await handleSubmit(true);
    setClosePromptBusy(false);
  }, [handleSubmit]);

  function getSelectedRegionName() {
    return regions.find((r: Region) => r.id === formData.regionId)?.name || "";
  }

  function getSelectedModelName() {
    return vehicleModels.find((m: VehicleModel) => m.id === formData.vehicleModelId)?.name || "";
  }

  function getSelectedModelCode() {
    return vehicleModels.find((m: VehicleModel) => m.id === formData.vehicleModelId)?.model_code || "";
  }

  /** Persist cover-letter fields so server-side preview reflects unsaved form edits. */
  const syncDocumentPreviewFields = useCallback(async (): Promise<boolean> => {
    const ffId = effectiveFieldFixId;
    if (!ffId) return true;
    try {
      await api.fieldFixes.update(ffId, {
        manufacturer_key: (formData.manufacturerKey || "").trim() || null,
        work_description: formData.description || null,
        work_summary: formData.workSummary || null,
        cft_number: formData.cftNumber || null,
        cft_type: formData.cftTeam || null,
        qm_release_date: formData.qmReleaseDate || null,
        target_end_date: formData.targetEndDate || null,
        mftbc_accounting_order: formData.mftbcAccountingOrder || null,
        labor_hours: Number(formData.laborHours) || 0,
        ff_qm_code_number: formData.ffQmCodeNumber || null,
        name: formData.name || undefined,
      });
      return true;
    } catch (err) {
      console.error("Sync document preview fields failed:", err);
      toast.error("Could not sync document fields before preview. Save as draft and try again.");
      return false;
    }
  }, [effectiveFieldFixId, formData]);

  const openDocumentPreview = useCallback(
    async (type: "cover_letter" | "work_order" | "vin_list" | "uploaded_file") => {
      if (type !== "uploaded_file") {
        const ok = await syncDocumentPreviewFields();
        if (!ok) return;
      }
      setPreviewType(type);
      setPreviewOpen(true);
    },
    [syncDocumentPreviewFields],
  );

  async function generateDocumentAndPreview(
    type: "cover_letter" | "work_order" | "vin_list",
    options?: { openPreview?: boolean },
  ) {
    setGeneratingDocuments(true);
    try {
      let ffId = effectiveFieldFixId;
      if (!ffId) {
        const savedId = await handleSubmit(true, { silent: true });
        ffId = parseUuid(savedId) ?? savedId ?? undefined;
        if (!ffId) return false;
      }

      const ok = await syncDocumentPreviewFields();
      if (!ok) return false;
      await api.fieldFixes.generateDocuments(ffId, {
        types: [type],
        scope: "QM",
        regenerate: false,
      });
      setPreviewRefreshKey((k) => k + 1);
      setPreviewType(type);
      if (options?.openPreview !== false) {
        setPreviewOpen(true);
      }
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not generate documents.";
      toast.error(msg);
      return false;
    } finally {
      setGeneratingDocuments(false);
    }
  }

  function getSelectedAggregateName() {
    return aggregates.find((a: Aggregate) => a.id === formData.aggregateId)?.name || "";
  }

  function getSelectedSubAggregateName() {
    return subAggregates.find((s: SubAggregate) => s.id === formData.subAggregateId)?.name || "";
  }

  if (editId && portalUserRole !== "creator") {
    return (
      <div className="flex flex-col items-center justify-center min-h-[240px] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">You do not have access to edit this field fix.</span>
      </div>
    );
  }

  if (loadingData) return null;

  /* Figma: 1716-56224 (main), 1916-46666 Step 1, 1916-50226 Step 2, 1916-50960 Step 3, 1916-51949 Step 4, 1916-52469/1916-52766 bottom bar */
  return (
    <div className="create-field-fix-screen w-full pb-16">
      <div className="w-full rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <Button
          type="button"
          variant="ghost"
          onClick={requestClose}
          className="h-auto px-0 text-sm font-semibold text-[#D80C0C] hover:bg-transparent hover:text-[#B0000C]"
        >
          <ChevronLeft className="mr-1 h-4 w-4" />
          {t("fieldFix.backToList")}
        </Button>

        <div className="flex items-center justify-between">
          <p className="create-field-fix-title mt-4 font-bold text-[#364153]">{t("fieldFix.createTitle")}</p>
          <div className="mt-4" />
        </div>

        <div className="mt-6 mb-8">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-[#364153]">
              {step === 1 && t("fieldFix.step1Heading")}
              {step === 2 && t("fieldFix.step2Heading")}
              {step === 3 && t("fieldFix.step3Heading")}
              {step === 4 && t("fieldFix.step4Heading")}
            </h2>
            <span className="text-sm font-medium text-slate-400">{t("fieldFix.stepProgress", { step })}</span>
          </div>
          <div className="mt-3 flex w-full gap-2.5">
            <div className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", step >= 1 ? "bg-[#D80C0C]" : "bg-slate-200")} />
            <div className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", step >= 2 ? "bg-[#D80C0C]" : "bg-slate-200")} />
            <div className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", step >= 3 ? "bg-[#D80C0C]" : "bg-slate-200")} />
            <div className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", step >= 4 ? "bg-[#D80C0C]" : "bg-slate-200")} />
          </div>
        </div>

        <div className="space-y-8 w-full">
          {step === 1 && (
            <div className="space-y-6" data-figma="1916-46666">
              {/* Field Fix Identification */}
              <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-sm">
                <h3 className="text-lg font-medium text-[#364153] mb-6 border-b border-gray-100 pb-4">
                  {t("fieldFix.sectionIdentification")}
                </h3>

                <div className="grid grid-cols-3 gap-6">
                  <FormField label={t("fieldFix.labelFieldFixName")} required error={stepFieldErrors.name}>
                    <Input
                      placeholder={t("fieldFix.phFieldFixName")}
                      value={formData.name || ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, name: e.target.value })}
                      className="std-input h-11"
                    />
                  </FormField>

                  <FormField label={t("fieldFix.labelSeverity")} required>
                    <DropdownSelect
                      value={formData.severity}
                      onValueChange={(v: string) => setFormData({ ...formData, severity: v })}
                      placeholder={t("fieldFix.phSeverity")}
                      triggerClassName={MAPPING_DROPDOWN_TRIGGER_EXTRA}
                      options={[
                        { value: "Low", label: t("fieldFix.severityLow") },
                        { value: "Medium", label: t("fieldFix.severityMedium") },
                        { value: "High", label: t("fieldFix.severityHigh") },
                        { value: "Critical", label: t("fieldFix.severityCritical") },
                      ]}
                    />
                  </FormField>

                  <FormField label={t("fieldFix.labelCampaignType")} required>
                    <div className="flex h-11 items-center px-4 bg-slate-50 border border-slate-200 rounded-lg text-[#364153]">
                        {formData.campaignType === "FBR"
                          ? t("fieldFix.fixBeforeRegistration")
                          : formData.campaignType || t("fieldFix.autoPopulatedByCft")}
                    </div>
                  </FormField>

                  <FormField label={t("fieldFix.labelCftNumber")} required error={stepFieldErrors.cftNumber}>
                    <div onPointerDown={() => void fetchCftList()} onFocusCapture={() => void fetchCftList()}>
                      <DropdownSelect
                        value={formData.cftNumber || ""}
                        disabled={loadingData}
                        placeholder={cftList.length === 0 ? t("fieldFix.phNoCompleteCfts") : t("fieldFix.phSelectCft")}
                        triggerClassName={MAPPING_DROPDOWN_TRIGGER_EXTRA}
                        searchable
                        pagination
                        options={cftList.map((cft: { cft_number: string }) => ({
                          value: cft.cft_number,
                          label: cft.cft_number,
                        }))}
                        onValueChange={(v: string) => {
                          const selectedCft = cftList.find((cft: any) => cft.cft_number === v);
                          const newCampaignType = selectedCft?.campaign_type || "Service";
                          const mappedCampaignType =
                            newCampaignType === "Fix Before Registration" || newCampaignType === "FBR"
                              ? "FBR"
                              : newCampaignType;
                          setIsFetchingCft(true);
                          setFormData({
                            ...formData,
                            cftNumber: v,
                            campaignType: mappedCampaignType as "Service" | "Recall" | "FBR",
                            wscCodes: [],
                            wscCode: "",
                          });
                        }}
                      />
                    </div>
                    {cftList.length === 0 && (
                      <p className="mt-1.5 text-xs text-slate-600">
                        {t("fieldFix.cftEmptyHelp")}{" "}
                        <Link
                          to="/code-generation/create"
                          className="font-medium text-[#d80c0c] underline-offset-2 hover:underline"
                        >
                          {t("fieldFix.cftEmptyCta")}
                        </Link>
                        <button
                          type="button"
                          onClick={() => void fetchCftList()}
                          className="ml-3 inline-flex items-center gap-1 font-medium text-[#364153] underline-offset-2 hover:underline"
                        >
                          <RefreshCw className="h-3 w-3" />
                          {t("fieldFix.refreshCfts", { defaultValue: "Refresh CFTs" })}
                        </button>
                      </p>
                    )}
                  </FormField>

                  <FormField label={t("fieldFix.labelCftTeam")} required error={stepFieldErrors.cftTeam}>
                    <DropdownSelect
                      value={formData.cftTeam || ""}
                      onValueChange={(v: string) => setFormData({ ...formData, cftTeam: v })}
                      placeholder={t("fieldFix.phCftTeam")}
                      triggerClassName={MAPPING_DROPDOWN_TRIGGER_EXTRA}
                      options={[
                        { value: "Powertrain", label: t("fieldFix.teamPowertrain") },
                        { value: "Chassis", label: t("fieldFix.teamChassis") },
                        { value: "Electrical", label: t("fieldFix.teamElectrical") },
                        { value: "Body", label: t("fieldFix.teamBody") },
                      ]}
                    />
                  </FormField>

                  <FormField label={t("fieldFix.labelManufacturerKey")}>
                    <Input
                      placeholder={t("fieldFix.phManufacturerKey")}
                      value={formData.manufacturerKey || ""}
                      maxLength={50}
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setFormData({ ...formData, manufacturerKey: e.target.value })
                      }
                      className="std-input h-11"
                    />
                  </FormField>
                </div>

                {/* Auto-generated Details Section */}
                <div className="mt-10 p-6 bg-[#FFF5F5] rounded-xl border border-[#FFE8E8] relative">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-[#D80C0C]" />
                      <h4 className="text-sm font-medium text-[#364153]">{t("fieldFix.autoGeneratedTitle")}</h4>
                    </div>
                    {isFetchingCft ? (
                      <span className="text-[10px] font-bold text-[#D80C0C] animate-pulse">{t("fieldFix.fetchingDetails")}</span>
                    ) : formData.cftNumber &&
                      (formData.wscCodes?.length ?? 0) > 0 &&
                      lastHydratedCftRef.current === String(formData.cftNumber).trim() ? (
                      <span className="text-[10px] text-green-600 font-bold flex items-center gap-1"><CheckCircle2 className="h-3 w-3" /> {t("fieldFix.detailsFetched")}</span>
                    ) : formData.cftNumber ? (
                      <span className="text-[10px] text-amber-600 font-bold flex items-center gap-1"><Clock className="h-3 w-3" /> {t("fieldFix.fetchingDetails")}</span>
                    ) : (
                      <span className="text-[10px] text-gray-400 font-medium flex items-center gap-1"><Clock className="h-3 w-3" /> {t("fieldFix.waitingCft")}</span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-6">
                    {/* MFTBC Accounting Order Number */}
                    <div className="bg-white p-4 rounded-lg border border-red-50 shadow-sm min-h-[90px] flex flex-col justify-center">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-3">{t("fieldFix.mftbcOrderLabel")}</p>
                      {formData.mftbcAccountingOrder ? (
                        <div className="bg-slate-50 border border-slate-100 rounded px-3 py-1.5 self-start">
                          <span className="text-xs font-bold text-slate-700 font-mono tracking-tight">{formData.mftbcAccountingOrder}</span>
                        </div>
                      ) : (
                        <p className="text-sm font-bold text-slate-200">------</p>
                      )}
                    </div>

                    {/* WSC Code */}
                    <div className="bg-white p-4 rounded-lg border border-red-50 shadow-sm min-h-[90px] flex flex-col justify-center relative transition-all duration-300">
                      <div className="flex items-center justify-between w-full mb-3">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t("fieldFix.wscCodeLabel")}</p>
                        {formData.wscCodes && formData.wscCodes.length > 1 && (
                          <div
                            className="flex items-center gap-1 text-[10px] font-bold text-[#D80C0C] cursor-pointer hover:underline select-none"
                            onClick={() => setWscExpanded(!wscExpanded)}
                          >
                            <span>
                              {wscExpanded ? t("fieldFix.showLess") : t("fieldFix.moreWsc", { count: formData.wscCodes.length - 1 })}
                            </span>
                            {wscExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-2 max-h-[200px] overflow-y-auto pr-1 custom-scrollbar">
                        {formData.wscCodes && formData.wscCodes.length > 0 ? (
                          (wscExpanded ? formData.wscCodes : formData.wscCodes.slice(0, 1)).map((w: WscCode, i: number) => (
                            <div key={i} className="bg-slate-50 border border-slate-100 rounded-md p-2 flex flex-col gap-0.5 animate-in fade-in slide-in-from-top-1 duration-200">
                              <span className="text-xs font-black text-slate-700">{w.wsc_code || "---"}</span>
                              <span className="text-[9px] font-semibold text-slate-400">{w.subtext || t("fieldFix.noCountriesMapped")}</span>
                            </div>
                          ))
                        ) : (
                          <p className="text-sm font-bold text-slate-200">------</p>
                        )}
                      </div>
                    </div>

                    {/* Kit Part Number */}
                    <div className="bg-white p-4 rounded-lg border border-red-50 shadow-sm min-h-[90px] flex flex-col justify-between relative group">
                      <div className="flex items-center justify-between w-full mb-2">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t("fieldFix.kitPartNumber")}</p>
                        {formData.kitParts && formData.kitParts.length > 0 && (
                          <div
                            className="flex items-center gap-1 text-[10px] font-bold text-[#D80C0C] cursor-pointer hover:bg-red-50 px-2 py-1 rounded-md transition-colors"
                            onClick={() => setKitPartsPreviewOpen(true)}
                          >
                            <Eye className="h-3 w-3" /> {t("fieldFix.kitViewList")}
                          </div>
                        )}
                      </div>

                      {formData.kitParts && formData.kitParts.length > 0 ? (
                        <div className="flex items-center gap-4">
                          <div className="bg-slate-50 border border-slate-100 rounded-md px-2 py-1.5 flex flex-col min-w-[60px]">
                            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">{t("fieldFix.totalKitParts")}</span>
                            <span className="text-sm font-black text-slate-800">{formData.kitParts.length}</span>
                          </div>
                          <div className="bg-slate-50 border border-slate-100 rounded-md px-2 py-1.5 flex flex-col min-w-[60px]">
                            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">{t("fieldFix.fsoParts")}</span>
                            <span className="text-sm font-black text-slate-800">{formData.kitParts.filter((p: KitPart) => (p.orderType || '').toLowerCase().includes('fso')).length}</span>
                          </div>
                          <div className="bg-slate-50 border border-slate-100 rounded-md px-2 py-1.5 flex flex-col min-w-[60px]">
                            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-tighter">{t("fieldFix.billableParts")}</span>
                            <span className="text-sm font-black text-slate-800">{formData.kitParts.filter((p: KitPart) => (p.orderType || '').toLowerCase() === 'billable').length}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm font-bold text-slate-200">------</p>
                      )}
                    </div>
                  </div>
                  {stepFieldErrors.wscCodes && (
                    <p className="mt-4 text-sm font-medium text-red-600">{stepFieldErrors.wscCodes}</p>
                  )}
                </div>
              </div>

              {/* Budget */}
              <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-sm">
                <h3 className="text-lg font-medium text-[#364153] mb-6 border-b border-gray-100 pb-4">{t("fieldFix.sectionBudget")}</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-6">
                  <FormField label={t("fieldFix.labelPartsCost")} required error={stepFieldErrors.partsCost}>
                    <Input
                      type="number"
                      min="0"
                      placeholder={t("fieldFix.phPartsCost")}
                      value={formData.partsCost ?? ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, partsCost: parseFloat(e.target.value) || 0 })}
                      className="std-input h-11"
                    />
                  </FormField>
                  <FormField label={t("fieldFix.labelLaborCost")} required error={stepFieldErrors.laborCost}>
                    <Input
                      type="number"
                      min="0"
                      placeholder={t("fieldFix.phLaborCost")}
                      value={formData.laborCost ?? ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, laborCost: parseFloat(e.target.value) || 0 })}
                      className="std-input h-11"
                    />
                  </FormField>
                  <FormField label={t("fieldFix.labelNonOemCost")} required error={stepFieldErrors.nonOemPartsCost}>
                    <Input
                      type="number"
                      min="0"
                      placeholder={t("fieldFix.phNonOemCost")}
                      value={formData.nonOemPartsCost ?? ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, nonOemPartsCost: parseFloat(e.target.value) || 0 })}
                      className="std-input h-11"
                    />
                  </FormField>
                  <FormField label={t("fieldFix.labelServiceCost")} required error={stepFieldErrors.serviceCost}>
                    <Input
                      type="number"
                      min="0"
                      placeholder={t("fieldFix.phServiceCost")}
                      value={formData.serviceCost ?? ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, serviceCost: parseFloat(e.target.value) || 0 })}
                      className="std-input h-11"
                    />
                  </FormField>
                  <FormField label={t("fieldFix.labelJimuhiCost")}>
                    <Input
                      type="number"
                      min="0"
                      placeholder={t("fieldFix.phJimuhiCost")}
                      value={formData.jimuhiCost ?? ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                        const raw = e.target.value;
                        setFormData({
                          ...formData,
                          jimuhiCost: raw === "" ? null : parseFloat(raw) || 0,
                        });
                      }}
                      className="std-input h-11"
                    />
                  </FormField>
                </div>
              </div>

              {/* Timeline */}
              <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-sm">
                <h3 className="text-lg font-medium text-[#364153] mb-6 border-b border-gray-100 pb-4">{t("fieldFix.sectionTimeline")}</h3>
                <div className="grid grid-cols-2 gap-8">
                  <FormField label={t("fieldFix.labelQmDate")} required error={stepFieldErrors.qmReleaseDate}>
                    <Input
                      type="date"
                      value={formData.qmReleaseDate || ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, qmReleaseDate: e.target.value })}
                      className="std-input h-11 text-gray-600"
                    />
                  </FormField>
                  <FormField label={t("fieldFix.labelTargetDate")} required error={stepFieldErrors.targetEndDate}>
                    <Input
                      type="date"
                      value={formData.targetEndDate || ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, targetEndDate: e.target.value })}
                      className="std-input h-11 text-gray-600 bg-gray-50/50"
                    />
                    <p className="text-[10px] text-gray-400 mt-1.5 italic">{t("fieldFix.targetDateAutoNote")}</p>
                  </FormField>
                </div>
              </div>

              {/* Vehicle Scope */}
              <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-sm">
                <h3 className="text-lg font-medium text-[#364153] mb-6 border-b border-gray-100 pb-4">{t("fieldFix.sectionVehicleScope")}</h3>
                <div className="grid grid-cols-4 gap-6">
                  <FormField label={t("fieldFix.labelAggregate")} required error={stepFieldErrors.aggregateId}>
                    <DropdownSelect
                      value={formData.aggregateId || ""}
                      onValueChange={(v: string) => setFormData({ ...formData, aggregateId: v })}
                      placeholder={t("fieldFix.phAggregate")}
                      triggerClassName={MAPPING_DROPDOWN_TRIGGER_EXTRA}
                      options={aggregates.map((a: Aggregate) => ({ value: a.id, label: a.name }))}
                    />
                  </FormField>

                  <FormField label={t("fieldFix.labelSubAggregate")}>
                    <DropdownSelect
                      value={formData.subAggregateId || ""}
                      onValueChange={(v: string) => setFormData({ ...formData, subAggregateId: v })}
                      placeholder={t("fieldFix.phSubAggregate")}
                      triggerClassName={MAPPING_DROPDOWN_TRIGGER_EXTRA}
                      options={
                        subAggregates.length > 0
                          ? subAggregates.map((s: SubAggregate) => ({ value: s.id, label: s.name }))
                          : [{ value: "none", label: t("fieldFix.selectAggregateFirst"), disabled: true }]
                      }
                    />
                  </FormField>
                  <FormField label={t("fieldFix.labelVehicleCategory")} required>
                    <DropdownSelect
                      value={formData.vehicleCategory || ""}
                      onValueChange={(v: string) => setFormData({ ...formData, vehicleCategory: v })}
                      placeholder={t("fieldFix.phVehicleCategory")}
                      triggerClassName={MAPPING_DROPDOWN_TRIGGER_EXTRA}
                      options={[
                        { value: "Truck", label: "Truck" },
                        { value: "Bus", label: "Bus" },
                      ]}
                    />
                  </FormField>

                  <FormField label={t("fieldFix.labelTreatmentParts")}>
                    <Input
                      placeholder={t("fieldFix.phTreatmentParts")}
                      value={formData.treatmentOfParts || ""}
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setFormData({ ...formData, treatmentOfParts: e.target.value })}
                      className="std-input h-11"
                    />
                  </FormField>
                </div>
              </div>

            </div>
          )}

          {step === 2 && (
            <div className="space-y-8 animate-in fade-in duration-500" data-figma="1916-50226">
              {stepFieldErrors.workProcedure && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                  {stepFieldErrors.workProcedure}
                </div>
              )}
              {stepFieldErrors.kitParts && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                  {stepFieldErrors.kitParts}
                </div>
              )}
              {/* Parts Identification Section */}
              <div className="bg-white rounded-xl border p-8 shadow-sm">
                <div className="flex items-center justify-between mb-8">
                  <h3 className="text-base font-medium text-[#364153]">{t("fieldFix.partsDetailsTitle")}</h3>
                  <div className="flex items-center space-x-2">
                    <Checkbox id="no-parts" checked={partsNotApplicable} onCheckedChange={(c: boolean | "indeterminate") => setPartsNotApplicable(!!c)} />
                    <Label htmlFor="no-parts" className="text-sm font-semibold text-slate-600 cursor-pointer">
                      {t("fieldFix.noPartsCheckbox")}
                    </Label>
                  </div>
                </div>


                <div className="space-y-6">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-4">
                      <h4 className="text-sm font-medium text-[#364153]">{t("fieldFix.partsListTitle")}</h4>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight">Loaded from master CFT data for {formData.cftNumber || "8000"}</p>
                    </div>
                    <Badge className="bg-[#fdf2f2] text-[#D80C0C] hover:bg-[#fdf2f2] border-none px-3 font-bold h-7 flex items-center gap-1.5 rounded-full ring-1 ring-[#fee2e2]">
                      <Package className="h-3 w-3" />
                      {formData.kitParts?.length || 0} Kit Parts
                    </Badge>
                  </div>

                  {formData.kitParts && formData.kitParts.length > 0 ? (
                    <div className="min-w-0 max-w-full overflow-x-auto rounded-xl border border-slate-100 ring-1 ring-slate-100 shadow-sm bg-white">
                      <Table variant="data" withScrollContainer={false}>
                        <TableHeader>
                          <TableRow className="h-11 border-0 hover:bg-transparent">
                            <TableHead className="w-12" />
                            <TableHead className="text-xs font-medium text-[#6A7282]">{t("fieldFix.thKitPartNumber")}</TableHead>
                            <TableHead className="text-xs font-medium text-[#6A7282]">{t("fieldFix.thDescription")}</TableHead>
                            <TableHead className="w-24 text-xs font-medium text-[#6A7282]">{t("fieldFix.thUnits")}</TableHead>
                            <TableHead className="w-32 text-xs font-medium text-[#6A7282]">{t("fieldFix.thOrderType")}</TableHead>
                            <TableHead className="w-24 text-xs font-medium text-[#6A7282]">{t("fieldFix.thSource")}</TableHead>
                            <TableHead className="w-32 pr-12 text-right text-xs font-medium text-[#6A7282]">No. of Child Parts</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {formData.kitParts.map((kitPart: KitPart, kitIndex: number) => (
                            <React.Fragment key={kitPart.id}>
                              <TableRow className={cn("h-14 border-0 border-t border-[#E7E7E7] transition-colors hover:bg-[#F5F6F8]", kitPart.isExpanded && "bg-[#fdf2f2]/10")}>
                                <TableCell>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-6 w-6 p-0 text-slate-400 hover:text-[#D80C0C]"
                                    disabled={!kitPart.childParts || kitPart.childParts.length === 0}
                                    onClick={() => {
                                      const updated = [...(formData.kitParts || [])];
                                      updated[kitIndex] = { ...updated[kitIndex], isExpanded: !updated[kitIndex].isExpanded };
                                      setFormData({ ...formData, kitParts: updated });
                                    }}
                                  >
                                    {kitPart.childParts && kitPart.childParts.length > 0 ? (
                                      kitPart.isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
                                    ) : (
                                      <div className="w-4 h-4" />
                                    )}
                                  </Button>
                                </TableCell>
                                <TableCell className="font-mono font-bold text-[11px] text-slate-700">{kitPart.kitPartNumber || "---"}</TableCell>
                                <TableCell className="text-[11px] font-semibold text-slate-600">
                                  {(() => {
                                    const raw = resolvePartDescription({
                                      part_number: kitPart.kitPartNumber,
                                      description: kitPart.descriptionEN || null,
                                    });
                                    return raw === "—" ? "-" : raw;
                                  })()}
                                </TableCell>
                                <TableCell className="text-[11px] font-bold text-slate-600">{kitPart.noOfUnits}</TableCell>
                                <TableCell>
                                  <Badge className={cn("text-[9px] font-bold px-2.5 h-5 border-none ring-1 ring-inset uppercase",
                                    kitPart.orderType === "Billable" ? "bg-blue-50 text-blue-700 ring-blue-100" : "bg-green-50 text-green-700 ring-green-100")}>
                                    {kitPart.orderType}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-[11px] font-medium text-slate-500 uppercase">{kitPart.sourceOfSupply || "Direct"}</TableCell>
                                <TableCell className="text-right pr-16 text-[11px] font-bold text-slate-600">
                                  <div className="flex items-center justify-end gap-4">
                                    <span>{kitPart.childParts?.length || 0}</span>
                                    {kitPart.isManual && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 w-6 p-0 text-red-300 hover:text-[#D80C0C] hover:bg-red-50"
                                        onClick={() => deleteManualPart(kitIndex)}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                              {kitPart.isExpanded && kitPart.childParts && kitPart.childParts.length > 0 && (
                                <TableRow className="bg-white hover:bg-white border-0">
                                  <TableCell colSpan={7} className="p-0">
                                    <div className="ml-14 mr-8 my-2 border border-red-50 rounded-lg overflow-hidden bg-red-50/5 shadow-sm">
                                      <Table>
                                        <TableHeader>
                                          <TableRow className="bg-[#fdf2f2]/40 h-9 hover:bg-[#fdf2f2]/40 border-0">
                                            <TableHead className="text-[9px] font-black text-slate-400 pl-8 uppercase tracking-widest">{t("fieldFix.thChildPartNumber")}</TableHead>
                                            <TableHead className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{t("fieldFix.thDescription")}</TableHead>
                                            <TableHead className="text-[9px] font-black text-slate-400 w-24 pr-8 uppercase tracking-widest text-right">{t("fieldFix.thUnits")}</TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {kitPart.childParts.map((child: ChildPart) => (
                                            <TableRow key={child.id} className="border-t border-red-50/50 h-9 hover:bg-red-50/20">
                                              <TableCell className="font-mono text-[10px] font-bold text-slate-500 pl-8">{child.partNumber}</TableCell>
                                              <TableCell className="text-[10px] font-semibold text-slate-500">
                                                {(() => {
                                                  const raw = resolvePartDescription({
                                                    part_number: child.partNumber,
                                                    description: child.description || null,
                                                  });
                                                  return raw === "—" ? "-" : raw;
                                                })()}
                                              </TableCell>
                                              <TableCell className="text-right pr-8 text-[10px] font-black text-slate-600">{child.quantity}</TableCell>
                                            </TableRow>
                                          ))}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  </TableCell>
                                </TableRow>
                              )}
                            </React.Fragment>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="bg-[#fff5f5] border border-[#feb2b2] rounded-md p-3 flex items-center gap-3 text-[#c53030]">
                        <div className="bg-[#fdd] rounded-full p-1">
                          <span className="font-bold text-xs">!</span>
                        </div>
                        <span className="text-xs font-semibold">{t("fieldFix.noKitInCft")}</span>
                      </div>

                      <div>
                        <Button
                          variant="ghost"
                          className="create-field-fix-red-outline-button h-9 px-4 rounded-md font-bold"
                          onClick={() => setIsAddPartOpen(true)}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          {t("fieldFix.addPartButton")}
                        </Button>
                      </div>
                    </div>
                  )}

                  {formData.kitParts && formData.kitParts.length > 0 && (
                    <div className="flex justify-end pt-2">
                      <Button
                        variant="ghost"
                        className="create-field-fix-red-outline-button create-field-fix-red-outline-dashed font-semibold"
                        onClick={() => setIsAddPartOpen(true)}
                      >
                        <Plus className="h-4 w-4 mr-2" />
                        {t("fieldFix.addPartButton")}
                      </Button>
                    </div>
                  )}
                </div>

              </div>


              {/* Work Procedure — Figma: #Order No., multi-select parts (kit + standalone), VIN upload */}
              <div className="bg-white rounded-xl border border-slate-200 p-8 shadow-sm">
                <h3 className="text-base font-medium text-[#364153] mb-6">{t("fieldFix.sectionWorkProcedure")}</h3>

                {formData.wscCodes && formData.wscCodes.length > 0 ? (
                  <>
                    <div className="space-y-6">
                      <p className="text-xs text-slate-500">
                        Work steps apply to this field fix. WSC-level segregation is used after CS releases to RO, not during creation.
                      </p>
                      <div className="space-y-4">
                        {workProcedures.map((proc, index) => {
                          const stepKey = `step-${proc.id}`;
                          const vinsForThisStep = vinRowsByStep[stepKey] || [];
                          const selectedParts = parseProcedurePartNumbers(proc);
                          return (
                            <div key={proc.id} className="bg-[#f5f6f8] border border-slate-200 rounded-lg p-4 space-y-4">
                              <div className="flex items-center justify-between">
                                <span className="bg-[#f0d6a1] text-slate-800 text-[10px] font-medium px-2 py-1 rounded-md">
                                  #Order No. {index + 1}
                                </span>
                                {workProcedures.length > 1 && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-8 w-8 p-0 border-[#D80C0C] text-[#D80C0C] hover:bg-red-50"
                                    onClick={() => removeProcedure(proc.id)}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                )}
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                  <Label className="text-xs text-slate-700">
                                    {t("fieldFix.labelStepDescription")} <span className="text-red-500">*</span>
                                  </Label>
                                  <Textarea
                                    placeholder={t("fieldFix.phDescription")}
                                    className="min-h-[63px] bg-white border-slate-200 rounded-md text-sm resize-none"
                                    value={proc.description}
                                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                                      handleProcedureChange(proc.id, "description", e.target.value)
                                    }
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <Label className="text-xs text-slate-700">
                                    {t("fieldFix.labelUploadVinList")} <span className="text-red-500">*</span>
                                  </Label>
                                  {vinsForThisStep.length === 0 ? (
                                    <div
                                      className="h-[63px] bg-white border border-dashed border-slate-300 rounded-[10px] flex items-center gap-3 px-4 cursor-pointer hover:border-[#D80C0C] hover:bg-[#fff3f3] transition-colors"
                                      onClick={() => document.getElementById(`vin-upload-${stepKey}`)?.click()}
                                    >
                                      <div className="bg-[#fff3f3] rounded-full p-2">
                                        <Upload className="h-5 w-5 text-[#D80C0C] rotate-180" />
                                      </div>
                                      <div>
                                        <p className="text-sm font-medium text-slate-700">{t("fieldFix.uploadVinFile")}</p>
                                        <p className="text-xs text-slate-500">{t("fieldFix.formatXlsxCsv")}</p>
                                      </div>
                                      <input
                                        type="file"
                                        id={`vin-upload-${stepKey}`}
                                        className="hidden"
                                        accept=".xlsx,.xls,.csv"
                                        onChange={(e: ChangeEvent<HTMLInputElement>) => handleVinFileUploadForStep(e, proc.id)}
                                      />
                                    </div>
                                  ) : (
                                    <div className="min-h-[63px] bg-green-50/80 border border-green-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2">
                                      <div className="flex items-center gap-3 min-w-0">
                                        <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
                                        <div className="min-w-0">
                                          <p className="text-sm font-bold text-green-800">{t("fieldFix.vinsUploaded")}</p>
                                          <p className="text-xs text-green-600 truncate" title={vinUploadMetaByStep[stepKey]?.name}>
                                            {vinUploadMetaByStep[stepKey]?.name ? (
                                              <span className="font-medium text-green-800">{vinUploadMetaByStep[stepKey].name}</span>
                                            ) : null}
                                            {vinUploadMetaByStep[stepKey]?.name ? " · " : ""}
                                            {vinsForThisStep.length.toLocaleString()} VINs
                                          </p>
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-2 shrink-0">
                                        {effectiveFieldFixId && vinUploadMetaByStep[stepKey]?.serverUploaded && (
                                          <Button
                                            type="button"
                                            variant="link"
                                            size="sm"
                                            className="text-xs font-bold text-[#D80C0C] h-auto p-0"
                                            onClick={async () => {
                                              try {
                                                const blob = await api.fieldFixes.downloadVinUploadBlob(
                                                  effectiveFieldFixId,
                                                  index + 1
                                                );
                                                triggerBlobDownload(
                                                  blob,
                                                  vinUploadMetaByStep[stepKey]?.name || `vin_step_${index + 1}.csv`
                                                );
                                              } catch (err: unknown) {
                                                const msg = err instanceof Error ? err.message : "Download failed.";
                                                toast.error(msg);
                                              }
                                            }}
                                          >
                                            Download file
                                          </Button>
                                        )}
                                        <Button
                                          type="button"
                                          variant="ghost"
                                          size="sm"
                                          className="text-xs font-bold text-slate-500 hover:text-red-600"
                                          onClick={() => {
                                            setVinListDirty(true);
                                            setVinRowsByStep((prev: Record<string, any[]>) => ({ ...prev, [stepKey]: [] }));
                                            setVinUploadMetaByStep((prev) => {
                                              const next = { ...prev };
                                              delete next[stepKey];
                                              return next;
                                            });
                                          }}
                                        >
                                          Remove
                                        </Button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                  <Label className="text-xs text-slate-700">
                                    {t("fieldFix.labelLaborHours")} <span className="text-red-500">*</span>
                                  </Label>
                                  <div className="relative">
                                    <Input
                                      type="number"
                                      min={0}
                                      step={0.1}
                                      placeholder={t("fieldFix.phLaborTime")}
                                      className="bg-white h-9 rounded-md pr-8"
                                      value={proc.laborTime ?? ""}
                                      onFocus={(e) => {
                                        if (proc.laborTime === 0) e.currentTarget.select();
                                      }}
                                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                                        const raw = e.target.value;
                                        if (raw === "") {
                                          handleProcedureChange(proc.id, "laborTime", 0);
                                          return;
                                        }
                                        const n = parseFloat(raw);
                                        handleProcedureChange(proc.id, "laborTime", Number.isFinite(n) ? n : 0);
                                      }}
                                    />
                                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">hr</span>
                                  </div>
                                </div>
                                <div className="space-y-1.5">
                                  <Label className="text-xs text-slate-700">
                                    {t("fieldFix.labelPartNumber")}
                                  </Label>
                                  <WorkProcedurePartMultiSelect
                                    options={procedurePartOptions}
                                    value={selectedParts}
                                    onChange={(next) => handleProcedureChange(proc.id, "partNumbers", next)}
                                    disabled={procedurePartOptions.length === 0}
                                    placeholder={t("fieldFix.phSelectParts")}
                                  />
                                  <p className="text-[10px] text-slate-400">
                                    Kit parts and standalone parts only — child line items are covered by the kit unless added separately above.
                                  </p>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                        <Button
                          type="button"
                          variant="ghost"
                          className="create-field-fix-red-outline-button h-8 text-sm font-medium"
                          onClick={() => addProcedure()}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          {t("fieldFix.addMore")}
                        </Button>
                      </div>
                    </div>

                    <div className="mt-8 pt-6 border-t border-slate-200 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <FormField label={t("fieldFix.labelWorkSummary")} required error={stepFieldErrors.workSummary}>
                          <Textarea
                            placeholder={t("fieldFix.phWorkSummary")}
                            className="min-h-[63px] bg-white resize-none border-slate-200 rounded-md p-3 text-sm"
                            value={formData.workSummary || ""}
                            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setFormData({ ...formData, workSummary: e.target.value })}
                          />
                        </FormField>
                        <FormField label={t("fieldFix.labelFailureDesc")} required error={stepFieldErrors.description}>
                          <Textarea
                            placeholder={t("fieldFix.phDescription")}
                            className="min-h-[63px] bg-white resize-none border-slate-200 rounded-md p-3 text-sm"
                            value={formData.description || ""}
                            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setFormData({ ...formData, description: e.target.value })}
                          />
                        </FormField>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-center py-8 bg-slate-50 rounded-lg border border-slate-100 border-dashed">
                    <p className="text-sm text-slate-500 font-medium">{t("fieldFix.needWscStep1")}</p>
                  </div>
                )}
              </div>

            </div>
          )}

          {step === 3 && (
            <div data-figma="1916-50960">
              <div className="space-y-6 animate-in fade-in duration-500">
                {stepFieldErrors.step3Vins && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                    {stepFieldErrors.step3Vins}
                  </div>
                )}
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-base font-semibold text-[#364153]">{t("fieldFix.vinListValidationTitle")}</h3>
                      <p className="mt-1 text-sm text-slate-500">{t("fieldFix.vinListValidationHint")}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      <Button
                        variant="ghost"
                        className="create-field-fix-next-button"
                        onClick={handleDemoValidateVinList}
                        disabled={isValidatingVinsDemo || isValidatingVinsFalcon}
                      >
                        {isValidatingVinsDemo ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            {t("fieldFix.validating")}
                          </>
                        ) : vinValidation.validated && vinListDirty ? (
                          t("fieldFix.revalidateVins")
                        ) : (
                          t("fieldFix.validateVinListDemo")
                        )}
                      </Button>
                      <Button
                        variant="outline"
                        className="h-10 border-slate-300 px-6 font-semibold text-slate-700 hover:bg-slate-50"
                        onClick={handleFalconValidateVinList}
                        disabled={
                          isValidatingVinsFalcon ||
                          isValidatingVinsDemo ||
                          falconApiConfigured === null ||
                          !falconVinValidateReady
                        }
                        title={falconVinValidateDisabledReason}
                      >
                        {isValidatingVinsFalcon ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            {t("fieldFix.validating")}
                          </>
                        ) : (
                          t("fieldFix.validateVinListFalcon")
                        )}
                      </Button>
                      {vinValidation.validated && (
                        <div
                          className={cn(
                            "flex items-center gap-2 text-sm font-semibold",
                            vinValidation.invalid.length ? "text-red-600" : "text-green-600"
                          )}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>
                            {vinValidation.invalid.length
                              ? t("fieldFix.invalidVinCount", { count: vinValidation.invalid.length })
                              : t("fieldFix.vinValidatedOk")}
                          </span>
                        </div>
                      )}
                    </div>

                    {vinUploadCard && (
                      <div className="max-w-lg rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-[#D80C0C] shadow-sm ring-1 ring-slate-100">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-800">{vinUploadCard.title}</p>
                            <p className="mt-1 text-xs font-medium text-slate-500">{vinUploadCard.subtitle}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {vinValidation.validated && vinValidation.summary && (
                      <>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <p className="text-xs font-medium text-slate-500">{t("fieldFix.totalVinsUploaded")}</p>
                            <p className="mt-2 text-[28px] font-bold leading-none text-slate-900">
                              {vinValidation.summary.totalEntries.toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <p className="text-xs font-medium text-slate-500">{t("fieldFix.valid")}</p>
                            <p className="mt-2 text-[28px] font-bold leading-none text-green-600">
                              {vinValidation.summary.validFormatCount.toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <p className="text-xs font-medium text-slate-500">{t("fieldFix.invalidVins")}</p>
                            <p className="mt-2 text-[28px] font-bold leading-none text-[#D80C0C]">
                              {vinValidation.summary.invalidFormatCount.toLocaleString()}
                            </p>
                          </div>
                          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                            <p className="text-xs font-medium text-slate-500">{t("fieldFix.duplicateVins")}</p>
                            <p className="mt-2 text-[28px] font-bold leading-none text-amber-500">
                              {vinValidation.summary.duplicatesMerged.toLocaleString()}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <Button
                            type="button"
                            variant="ghost"
                            className="create-field-fix-next-button"
                            onClick={handleOpenVinList}
                          >
                            <Eye className="mr-2 h-4 w-4" />
                            {t("fieldFix.viewVinList")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            className="h-10 border-slate-300 px-6 font-semibold text-slate-700 hover:bg-slate-50"
                            onClick={handleDownloadVinList}
                          >
                            <Download className="mr-2 h-4 w-4" />
                            {t("fieldFix.downloadVinList")}
                          </Button>
                          {vinValidation.invalid.length > 0 && (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-10 border-[#D80C0C] px-6 font-semibold text-[#D80C0C] hover:bg-red-50"
                              onClick={handleDownloadInvalidVinList}
                            >
                              <Download className="mr-2 h-4 w-4" />
                              {t("fieldFix.downloadInvalidVinList")}
                            </Button>
                          )}
                          {effectiveFieldFixId && (
                            <Button
                              type="button"
                              variant="outline"
                              className="h-10 border-slate-300 px-6 font-semibold text-slate-700 hover:bg-slate-50"
                              onClick={handleDownloadValidatedListExport}
                            >
                              <Download className="mr-2 h-4 w-4" />
                              {t("fieldFix.downloadValidatedCsv")}
                            </Button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-[#364153]">{t("fieldFix.generateDocumentsTitle")}</h3>
                    </div>
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <Button
                        variant="ghost"
                        className="create-field-fix-next-button"
                        disabled={generatingDocuments}
                        onClick={() => {
                          void generateDocumentAndPreview("cover_letter");
                        }}
                      >
                        {generatingDocuments ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="mr-2 h-4 w-4" />
                        )}
                        {generatingDocuments
                          ? t("fieldFix.generatingDocuments", { defaultValue: "Generating…" })
                          : t("fieldFix.generateDocumentsBtn")}
                      </Button>
                      <p className="text-xs font-medium text-slate-500">{t("fieldFix.generateDocumentsHint")}</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
                  <h3 className="mb-6 text-base font-semibold text-[#364153]">{t("fieldFix.techDocsTitle")}</h3>

                  <div
                    className="flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/40 p-10 text-center transition-all hover:border-[#D80C0C] hover:bg-red-50/20 group"
                    onClick={() => document.getElementById("multi-doc-upload")?.click()}
                  >
                    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-slate-100 transition-colors group-hover:bg-red-100">
                      <Upload className="h-7 w-7 text-slate-300 group-hover:text-[#D80C0C]" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700">{t("fieldFix.dropFilesBrowse")}</p>
                    <p className="mt-2 text-xs font-medium text-slate-400">{t("fieldFix.supportedFormats")}</p>
                    <Button variant="outline" className="mt-5 h-9 px-6 text-xs font-semibold">
                      {t("fieldFix.selectFiles")}
                    </Button>
                    <input
                      type="file"
                      id="multi-doc-upload"
                      className="hidden"
                      accept=".pdf,.doc,.docx,.xls,.xlsx"
                      multiple
                      onChange={(e: ChangeEvent<HTMLInputElement>) => {
                        const files = Array.from(e.target.files || []);
                        if (files.length > 0) {
                          setAdditionalDocuments((prev) => [...prev, ...files]);
                        }
                        e.target.value = "";
                      }}
                    />
                  </div>

                  {additionalDocuments.length > 0 && (
                    <div className="mt-6 space-y-3">
                      {additionalDocuments.map((file: File, i: number) => (
                        <div key={`${file.name}-${i}`} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-50 text-slate-400">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div>
                              <span className="block text-sm font-semibold tracking-tight text-slate-700">{file.name}</span>
                              <span className="block text-xs font-medium text-slate-400">{formatFileSize(file.size)}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-slate-400 hover:bg-blue-50 hover:text-blue-600"
                              onClick={() => {
                                setPreviewFile(file);
                                void openDocumentPreview("uploaded_file");
                              }}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              onClick={() => {
                                setAdditionalDocuments((prev) => prev.filter((_, idx) => idx !== i));
                              }}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8" data-figma="1916-51949">
              <div className="lg:col-span-2 bg-white rounded-xl border p-6 shadow-sm">
                <h3 className="text-base font-medium text-[#364153] mb-6">{t("fieldFix.reviewDetails")}</h3>

                <Accordion type="single" collapsible defaultValue="identification" className="w-full space-y-3">
                  <AccordionItem value="identification" className="border border-slate-200 rounded-xl overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline text-sm font-medium text-slate-700">
                      {t("fieldFix.accordionIdentification")}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <dl className="grid grid-cols-2 gap-y-3 text-sm">
                          <dt className="text-slate-500">{t("fieldFix.dtFieldFixName")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.name || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtCampaignType")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.campaignType || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtSeverity")}</dt>
                          <dd className="text-right">
                            <Badge className={cn("border-none font-bold", formData.severity === "High" || formData.severity === "Critical" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600")}>
                              {formData.severity || "---"}
                            </Badge>
                          </dd>
                          <dt className="text-slate-500">{t("fieldFix.dtCftNumber")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.cftNumber || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtCftType")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.cftTeam || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtBudgetAllocated")}</dt>
                          <dd className="text-slate-800 font-medium text-right">${formData.budgetAllocated?.toLocaleString() || "0"}</dd>
                        </dl>
                      </div>
                    </AccordionContent>
                  </AccordionItem>

                  <AccordionItem value="timeline" className="border border-slate-200 rounded-xl overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline text-sm font-medium text-slate-700">
                      {t("fieldFix.accordionTimeline")}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <dl className="grid grid-cols-2 gap-y-3 text-sm">
                          <dt className="text-slate-500">{t("fieldFix.dtQmDate")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.qmReleaseDate || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtTargetDate")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.targetEndDate || "---"}</dd>
                        </dl>
                      </div>
                    </AccordionContent>
                  </AccordionItem>

                  <AccordionItem value="vehicle" className="border border-slate-200 rounded-xl overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline text-sm font-medium text-slate-700">
                      {t("fieldFix.accordionVehicle")}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                        <dl className="grid grid-cols-2 gap-y-3 text-sm">
                          <dt className="text-slate-500">{t("fieldFix.dtVehicleCategory")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{formData.vehicleCategory || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtAggregate")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{getSelectedAggregateName() || "---"}</dd>
                          <dt className="text-slate-500">{t("fieldFix.dtSubAggregate")}</dt>
                          <dd className="text-slate-800 font-medium text-right">{getSelectedSubAggregateName() || "---"}</dd>
                        </dl>
                      </div>
                    </AccordionContent>
                  </AccordionItem>

                  <AccordionItem value="work" className="border border-slate-200 rounded-xl overflow-hidden">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline text-sm font-medium text-slate-700">
                      {t("fieldFix.accordionWork")}
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                            <p className="text-xs font-medium text-slate-500">{t("fieldFix.totalKitPartsShort")}</p>
                            <p className="text-2xl font-bold text-slate-900 mt-1">{formData.kitParts?.length ?? 0}</p>
                          </div>
                          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                            <p className="text-xs font-medium text-slate-500">{t("fieldFix.totalChildParts")}</p>
                            <p className="text-2xl font-bold text-slate-900 mt-1">
                              {(formData.kitParts || []).reduce((s, kp) => s + (kp.childParts?.length || 0), 0)}
                            </p>
                          </div>
                        </div>
                        <div className="bg-slate-50 rounded-xl p-4 border border-slate-100">
                          <p className="text-xs font-medium text-slate-500 mb-2">{t("fieldFix.workSummaryLabel")}</p>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">{formData.workSummary || "—"}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-600 mb-3">{t("fieldFix.workProcedureLabel")}</p>
                          <div className="space-y-3">
                            {workProcedures.length === 0 ? (
                              <p className="text-sm text-slate-500">{t("fieldFix.noWorkSteps")}</p>
                            ) : (
                              workProcedures.map((p, idx) => {
                                const titleLine = (p.description || "").trim().split(/\n/)[0] || `Step ${idx + 1}`;
                                const partTags = parseProcedurePartNumbers(p);
                                return (
                                  <div
                                    key={p.id}
                                    className="flex gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                                  >
                                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-600">
                                      {idx + 1}
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-2">
                                      <p className="text-sm font-semibold text-slate-900">{titleLine}</p>
                                      {(p.description || "").includes("\n") && (
                                        <p className="text-xs text-slate-600 whitespace-pre-wrap">
                                          {(p.description || "").split(/\n/).slice(1).join("\n").trim()}
                                        </p>
                                      )}
                                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
                                        <span className="inline-flex items-center gap-1.5">
                                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                                          {t("fieldFix.laborHoursShort")} {Number(p.laborTime || 0).toFixed(1)} {t("fieldFix.hoursUnit")}
                                        </span>
                                        <span className="inline-flex items-center gap-1.5 min-w-0">
                                          <Package className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                          <span className="text-slate-500 shrink-0">{t("fieldFix.partNoLabel")}</span>
                                          <span className="flex flex-wrap gap-1">
                                            {partTags.length === 0 ? (
                                              <span className="text-slate-400">—</span>
                                            ) : (
                                              partTags.map((pn) => (
                                                <Badge
                                                  key={pn}
                                                  variant="secondary"
                                                  className="font-mono text-[10px] font-semibold bg-slate-100 text-slate-700 border-slate-200"
                                                >
                                                  {pn}
                                                </Badge>
                                              ))
                                            )}
                                          </span>
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </div>

              <div className="bg-white rounded-xl border p-6 shadow-sm">
                <h3 className="text-base font-medium text-[#364153] mb-6">{t("fieldFix.documentsPreview")}</h3>

                <div className="space-y-6">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500">{t("fieldFix.systemGenerated")}</p>
                    {[
                      { label: t("fieldFix.coverLetter"), type: "cover_letter" as const },
                      { label: t("fieldFix.workOrder"), type: "work_order" as const },
                    ].map((d) => (
                      <div key={d.type} className="flex items-center justify-between p-3 bg-white border border-slate-100 rounded-xl">
                        <div className="flex items-center gap-3">
                          <FileText className="h-4 w-4 text-slate-300" />
                          <span className="text-xs font-bold text-slate-700">{d.label}</span>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                          onClick={() => {
                            void generateDocumentAndPreview(d.type);
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500">{t("fieldFix.uploaded")}</p>
                    {additionalDocuments.length === 0 ? (
                      <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 text-xs text-slate-500">
                        {t("fieldFix.noUploadedDocs")}
                      </div>
                    ) : (
                      additionalDocuments.map((file: File, i: number) => (
                        <div key={`${file.name}-${i}`} className="flex items-center justify-between p-3 bg-white border border-slate-100 rounded-xl">
                          <div className="flex items-center gap-3">
                            <FileText className="h-4 w-4 text-slate-300" />
                            <span className="text-xs font-bold text-slate-700 truncate">{file.name}</span>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 w-7 p-0 text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                            onClick={() => {
                              setPreviewFile(file);
                              void openDocumentPreview("uploaded_file");
                            }}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>

        <div className="mt-8 flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={step <= 1}
            onClick={() => setStep(step - 1)}
            className="h-10 gap-2 rounded-lg border-slate-200 px-6 font-medium text-slate-700 hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
            {t("fieldFix.back")}
          </Button>

          <div className="flex flex-wrap items-center gap-3 sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              className="create-field-fix-green-outline-button h-10 gap-2 rounded-lg px-6 font-medium"
              onClick={handleOpenFalconPreview}
            >
              <RefreshCw className="h-4 w-4" />
              {falconAlreadySynced ? t("fieldFix.resyncToFalcon") : t("fieldFix.syncToFalcon")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2 rounded-lg border-slate-300 px-6 font-medium text-slate-800 hover:bg-slate-50"
              onClick={() => handleSubmit(true)}
              disabled={finalSubmitBusy}
            >
              <Save className="h-4 w-4" />
              {t("fieldFix.saveAsDraft")}
            </Button>
            {step < 4 ? (
              <Button
                type="button"
                variant="ghost"
                className="create-field-fix-next-button"
                onClick={handleNextStep}
              >
                {t("fieldFix.next")}
                <ChevronRight className="h-4 w-4" />
              </Button>
            ) : showDirectReturnOnFinalStep ? (
              <div className="flex flex-wrap items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  className="create-field-fix-red-outline-button h-auto min-h-10 gap-2 rounded-lg px-6 py-2.5 font-medium text-center leading-snug max-w-[min(92vw,22rem)] sm:max-w-none"
                  disabled={finalSubmitBusy || !hasReturnInHistory}
                  title={
                    !hasReturnInHistory
                      ? t("fieldFix.noReturnTitle")
                      : t("fieldFix.directReturnTooltip")
                  }
                  onClick={() => handleSubmit(false, { directToReturner: true })}
                >
                  {t("fieldFix.releaseDirectlyPrefix")} {directReturnDisplayName}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="create-field-fix-next-button"
                  disabled={finalSubmitBusy}
                  onClick={() => handleSubmit(false)}
                >
                  {t("fieldFix.releaseForApproval")}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="create-field-fix-next-button"
                disabled={finalSubmitBusy}
                onClick={() => handleSubmit(false)}
              >
                {t("fieldFix.releaseForApproval")}
              </Button>
            )}
          </div>
        </div>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="h-[min(92vh,960px)] w-[min(92vw,920px)] max-w-[calc(100%-1rem)] overflow-hidden border-0 bg-[#f4f5f7] p-0 shadow-2xl sm:max-w-[min(92vw,920px)] flex flex-col rounded-2xl">
          <DialogTitle className="sr-only">{t("fieldFix.documentPreviewAria")}</DialogTitle>
          <div className="flex-1 min-h-0 flex flex-col relative">
            <DocumentPreview
              key={`${previewType}-${previewRefreshKey}`}
              type={previewType}
              file={previewFile}
              documentFlow="QM"
              previewDraft={false}
              fieldFixId={
                previewType === "uploaded_file"
                  ? technicalDocsFieldFixId || undefined
                  : previewType === "work_order" || previewType === "cover_letter" || previewType === "vin_list"
                    ? effectiveFieldFixId
                    : undefined
              }
              serverDocumentType={undefined}
              serverFileName={previewFile?.name}
              data={{
                name: formData.name,
                cftNumber: formData.cftNumber,
                cftType: formData.cftTeam,
                campaignType: formData.campaignType,
                regionName: getSelectedRegionName(),
                regionCode: regions.find((r) => r.id === formData.regionId)?.code,
                vehicleModelName: getSelectedModelName(),
                modelCode: getSelectedModelCode(),
                aggregateName: getSelectedAggregateName(),
                totalVINs: formData.totalVINs,
                workSummary: formData.workSummary,
                workDescription: formData.description,
                qmReleaseDate: formData.qmReleaseDate,
                targetEndDate: formData.targetEndDate,
                wscCode: formData.wscCode,
                wscCodes: formData.wscCodes,
                mftbcAccountingOrder: formData.mftbcAccountingOrder,
                laborHours: formData.laborHours,
                budgetAllocated: formData.budgetAllocated,
                ffQmCodeNumber: formData.ffQmCodeNumber,
                manufacturerKey: formData.manufacturerKey,
              }}
              procedures={proceduresFlat}
              vinRows={vinRows}
              onApprove={(file?: File) => {
                if (file) {
                  setAdditionalDocuments((prev) => [...prev, file]);
                }
                if (previewType === "cover_letter") {
                  setDocumentsConfirmed((prev) => ({ ...prev, coverLetter: true }));
                  void generateDocumentAndPreview("work_order");
                } else if (previewType === "work_order") {
                  setDocumentsConfirmed((prev) => ({ ...prev, workOrder: true }));
                  setPreviewOpen(false);
                }
              }}
              onClose={() => setPreviewOpen(false)}
              isSequentialFlow={true}
            />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={closePromptOpen} onOpenChange={setClosePromptOpen}>
        <DialogContent className="max-w-md rounded-xl border border-slate-200 bg-white p-0 shadow-xl">
          <div className="px-6 py-5 border-b border-slate-100">
            <DialogTitle className="text-lg font-semibold text-slate-900">
              {t("fieldFix.closePromptTitle", { defaultValue: "Close field fix?" })}
            </DialogTitle>
            <p className="mt-2 text-sm text-slate-600">
              {t("fieldFix.closePromptBody", {
                defaultValue: "Do you want to save this field fix as draft before closing, or discard it?",
              })}
            </p>
          </div>
          <div className="flex items-center justify-end gap-3 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              onClick={handleDiscardAndClose}
              disabled={closePromptBusy}
              className="rounded-lg border-slate-300"
            >
              {t("fieldFix.discard", { defaultValue: "Discard" })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={handleSaveDraftAndClose}
              disabled={closePromptBusy}
              className="create-field-fix-next-button"
            >
              {closePromptBusy
                ? t("fieldFix.savingDraft", { defaultValue: "Saving..." })
                : t("fieldFix.saveAsDraft", { defaultValue: "Save as draft" })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={falconPreviewOpen} onOpenChange={setFalconPreviewOpen}>
        <DialogContent className="w-[min(900px,calc(100vw-2rem))] max-w-[min(900px,calc(100vw-2rem))] sm:max-w-[min(900px,calc(100vw-2rem))] max-h-[92vh] overflow-hidden rounded-2xl border border-[#E5E7EB] shadow-2xl p-0 flex flex-col">
          <DialogHeader className="border-b border-[#EAECF0] px-5 py-4 pr-12 shrink-0 text-left">
            <DialogTitle className="text-[16px] font-semibold text-[#111827]">{t("fieldFix.syncDzsTitle")}</DialogTitle>
            {[formData.name, formData.ffQmCodeNumber].some((v) => (v || "").trim()) ? (
              <p className="mt-1 inline-flex w-fit max-w-full truncate rounded-md bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#475467]">
                {[formData.name, formData.ffQmCodeNumber]
                  .map((v) => (v || "").trim())
                  .filter(Boolean)
                  .join(" ")}
              </p>
            ) : null}
            <p className="mt-2 text-xs text-[#667085]">{t("fieldFix.syncDzsSubtitle")}</p>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto p-4">
            {falconPreviewLoading ? (
              <div className="flex items-center gap-3 text-sm text-[#667085]">
                <Loader2 className="h-4 w-4 animate-spin" />
                {t("fieldFix.loadingPreview")}
              </div>
            ) : falconPreviewError ? (
              <div className="text-sm text-red-600 font-medium">{falconPreviewError}</div>
            ) : falconSyncSuccessMessage ? (
              <div className="text-sm text-emerald-700 font-medium">{falconSyncSuccessMessage}</div>
            ) : (
              <div className="space-y-4">
                <div className="overflow-auto rounded-xl border border-[#EAECF0]">
                  <table className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-[12px]">
                    <thead className="sticky top-0 z-10 bg-[#F9FAFB]">
                      <tr>
                        <th className="w-10 border-b border-r border-[#EAECF0] px-3 py-3 font-medium text-[#667085]" />
                        {[
                          t("fieldFix.thFieldFixCode"),
                          t("fieldFix.thProcedure"),
                          t("fieldFix.thPartNo"),
                          t("fieldFix.thLaborHours"),
                          t("fieldFix.thVinCount"),
                        ].map((header, index, arr) => (
                          <th
                            key={header}
                            className={cn(
                              "border-b border-r border-[#EAECF0] px-3 py-3 font-medium text-[#667085]",
                              index === arr.length - 1 && "border-r-0 text-right",
                            )}
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(falconPreviewRows || []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-3 py-10 text-center text-sm text-[#667085]">
                            {t("fieldFix.noPreviewRows")}
                          </td>
                        </tr>
                      ) : (
                        falconPreviewRows.map((r: any, idx: number) => {
                          const fieldFixCode =
                            r.field_fix_code ||
                            (r.wsc_code && r.order_number ? `${r.wsc_code}-${r.order_number}` : r.wsc_code || "");
                          const rowVins = Array.isArray(r.vins) ? r.vins : [];
                          const vinCount = Number(r.vin_count) || rowVins.length || 0;
                          const isExpanded = expandedPreviewRows.has(idx);
                          const canExpand = vinCount > 0;
                          const toggleExpanded = () => {
                            if (!canExpand) return;
                            setExpandedPreviewRows((prev) => {
                              const next = new Set(prev);
                              if (next.has(idx)) next.delete(idx);
                              else {
                                next.add(idx);
                                setFalconPreviewVinPages((pages) => ({ ...pages, [idx]: 1 }));
                              }
                              return next;
                            });
                          };

                          return (
                            <tr
                              key={idx}
                              className={cn(
                                idx % 2 === 0 ? "bg-white" : "bg-[#FCFCFD]",
                                isExpanded && "bg-[#FFF5F5]",
                              )}
                            >
                              <td className="border-b border-r border-[#EAECF0] px-3 py-3 align-top">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-6 w-6 p-0 text-[#667085] hover:text-[#155DFC]"
                                  disabled={!canExpand}
                                  onClick={toggleExpanded}
                                  aria-label={t("fieldFix.thViewVins")}
                                  aria-expanded={isExpanded}
                                >
                                  {canExpand ? (
                                    isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
                                  ) : (
                                    <div className="h-4 w-4" />
                                  )}
                                </Button>
                              </td>
                              <td className="border-b border-r border-[#EAECF0] px-3 py-3 align-top font-mono font-semibold text-[#364153]">
                                {fieldFixCode}
                              </td>
                              <td className="border-b border-r border-[#EAECF0] px-3 py-3 align-top text-[#364153]">
                                {r.procedure || "—"}
                              </td>
                              <td className="border-b border-r border-[#EAECF0] px-3 py-3 align-top font-mono text-[#364153]">
                                {r.part_number || "—"}
                              </td>
                              <td className="border-b border-r border-[#EAECF0] px-3 py-3 align-top text-[#364153]">
                                {Number(r.labour_hours || 0).toFixed(1)}
                              </td>
                              <td className="border-b border-[#EAECF0] px-3 py-3 align-top text-right">
                                <button
                                  type="button"
                                  onClick={toggleExpanded}
                                  disabled={!canExpand}
                                  className={cn(
                                    "tabular-nums text-sm font-medium",
                                    canExpand
                                      ? "text-[#155DFC] hover:underline cursor-pointer"
                                      : "text-[#364153] cursor-default",
                                  )}
                                  aria-label={t("fieldFix.thViewVins")}
                                  aria-expanded={isExpanded}
                                >
                                  {vinCount.toLocaleString()}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {(falconPreviewRows || []).map((r: any, idx: number) => {
                  if (!expandedPreviewRows.has(idx)) return null;
                  const fieldFixCode =
                    r.field_fix_code ||
                    (r.wsc_code && r.order_number ? `${r.wsc_code}-${r.order_number}` : r.wsc_code || "");
                  const rowVins = Array.isArray(r.vins) ? r.vins : [];
                  const vinCount = Number(r.vin_count) || rowVins.length || 0;
                  const drilldownRows = buildFalconPreviewVinDrilldownRows(
                    r,
                    vinDetailByVin,
                    countries,
                    regions,
                    formData.wscCodes || []
                  );
                  const totalVinRows = drilldownRows.length;
                  const totalVinPages = Math.max(1, Math.ceil(totalVinRows / FALCON_PREVIEW_VINS_PER_PAGE) || 1);
                  const currentVinPage = Math.min(
                    Math.max(1, falconPreviewVinPages[idx] || 1),
                    totalVinPages
                  );
                  const vinStartIndex = totalVinRows === 0 ? 0 : (currentVinPage - 1) * FALCON_PREVIEW_VINS_PER_PAGE;
                  const pagedDrilldownRows = drilldownRows.slice(
                    vinStartIndex,
                    vinStartIndex + FALCON_PREVIEW_VINS_PER_PAGE
                  );
                  const vinEndIndex = Math.min(vinStartIndex + pagedDrilldownRows.length, totalVinRows);

                  return (
                    <div key={`vin-panel-${idx}`} className="space-y-4 rounded-xl border border-[#EAECF0] bg-[#FCFCFD] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[13px] font-semibold text-[#111827]">
                          {t("fieldFix.vinLevelSegregationTitle", { defaultValue: "VIN Level Segregation" })}
                        </p>
                        <span className="inline-flex rounded-md bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#475467]">
                          {fieldFixCode}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                        <DrilldownMetric label={t("fieldFix.drilldownTotal", { defaultValue: "Total" })} value={vinCount.toLocaleString()} />
                        <DrilldownMetric label={t("fieldFix.drilldownCompleted", { defaultValue: "Completed" })} value="0" />
                        <DrilldownMetric
                          label={t("fieldFix.drilldownInProgress", { defaultValue: "In Progress" })}
                          value={vinCount.toLocaleString()}
                        />
                        <DrilldownMetric label={t("fieldFix.drilldownRows", { defaultValue: "Rows" })} value={drilldownRows.length.toLocaleString()} />
                      </div>
                      <DrilldownTable
                        headers={[
                          t("fieldFix.drilldownVinNumber", { defaultValue: "VIN Number" }),
                          t("fieldFix.drilldownWscCode", { defaultValue: "WSC Code" }),
                          t("fieldFix.drilldownRegion", { defaultValue: "Region" }),
                          t("fieldFix.drilldownCountry", { defaultValue: "Country" }),
                          t("fieldFix.drilldownVinStatus", { defaultValue: "VIN Status" }),
                          t("fieldFix.drilldownCompletionDate", { defaultValue: "Completion Date" }),
                        ]}
                        rows={pagedDrilldownRows.map((row) => [
                          row.vin,
                          row.wscCode,
                          row.region,
                          row.country,
                          row.vinStatus,
                          row.completionDate,
                        ])}
                        emptyMessage={t("fieldFix.drilldownNoVinRows", { defaultValue: "No VIN rows available." })}
                      />
                      {totalVinRows > 0 ? (
                        <div className="flex flex-col gap-3 text-sm text-[#667085] sm:flex-row sm:items-center sm:justify-between">
                          <span>{t("fieldFix.showingResults", { end: vinEndIndex, total: totalVinRows })}</span>
                          <div className="flex items-center justify-end gap-2">
                            <div className="flex h-8 min-w-8 items-center justify-center rounded-md border border-[#EAECF0] bg-white px-2 text-sm font-medium text-[#364153]">
                              {currentVinPage}
                            </div>
                            <span className="text-sm text-[#667085]">{t("fieldFix.ofPages", { total: totalVinPages })}</span>
                            <div className="flex overflow-hidden rounded-md border border-[#EAECF0] bg-white">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 rounded-none border-r border-[#EAECF0] p-0 hover:bg-[#F9FAFB]"
                                disabled={currentVinPage === 1}
                                onClick={() =>
                                  setFalconPreviewVinPages((pages) => ({
                                    ...pages,
                                    [idx]: Math.max(1, currentVinPage - 1),
                                  }))
                                }
                                aria-label={t("notifications.common.previous", { defaultValue: "Previous" })}
                              >
                                <ChevronLeft className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 rounded-none p-0 hover:bg-[#F9FAFB]"
                                disabled={currentVinPage === totalVinPages}
                                onClick={() =>
                                  setFalconPreviewVinPages((pages) => ({
                                    ...pages,
                                    [idx]: Math.min(totalVinPages, currentVinPage + 1),
                                  }))
                                }
                                aria-label={t("notifications.common.next", { defaultValue: "Next" })}
                              >
                                <ChevronRight className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="px-5 py-4 bg-white border-t border-[#EAECF0] shrink-0">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              {(falconPreviewRows || []).length > 0 ? (
                <div className="flex items-center gap-6 text-sm font-medium text-slate-700">
                  <span>
                    {t("fieldFix.totalVinsLabel")}{" "}
                    <strong className="text-slate-900">
                      {(falconPreviewRows as any[]).reduce((sum, r) => sum + (Number(r.vin_count) || 0), 0)}
                    </strong>
                  </span>
                  <span>
                    {t("fieldFix.totalRecordsLabel")}{" "}
                    <strong className="text-slate-900">{falconPreviewRows.length}</strong>
                  </span>
                </div>
              ) : (
                <div />
              )}
              <div className="flex items-center justify-end gap-3">
                <Button variant="outline" onClick={() => setFalconPreviewOpen(false)} disabled={falconPreviewLoading}>
                  {t("notifications.common.cancel")}
                </Button>
                <Button
                  className="font-bold"
                  onClick={() => {
                    setFalconConfirmError(null);
                    setDzsConfirmSyncOpen(true);
                  }}
                  disabled={
                    falconPreviewLoading || !!falconPreviewError || (falconPreviewRows || []).length === 0
                  }
                >
                  {falconAlreadySynced ? t("fieldFix.resyncToFalcon") : t("fieldFix.syncToFalcon")}
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* DZS Sync confirmation */}
      <Dialog
        open={dzsConfirmSyncOpen}
        onOpenChange={(open) => {
          setDzsConfirmSyncOpen(open);
          if (!open) setFalconConfirmError(null);
        }}
      >
        <DialogContent className="max-w-md rounded-2xl border border-slate-200 shadow-xl p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">{t("fieldFix.confirmSyncTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-slate-600 py-2">{t("fieldFix.confirmSyncBody")}</p>
          {falconConfirmError ? (
            <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
              {falconConfirmError}
            </p>
          ) : null}
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="outline" onClick={() => setDzsConfirmSyncOpen(false)} disabled={falconPreviewLoading}>
              {t("notifications.csv.no")}
            </Button>
            <Button className="font-bold" onClick={handleConfirmFalconSync} disabled={falconPreviewLoading}>
              {falconPreviewLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("fieldFix.falconSyncing", { defaultValue: "Syncing…" })}
                </>
              ) : (
                t("notifications.csv.yes")
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* VIN data preview modal */}
      <Dialog open={vinModalOpen} onOpenChange={setVinModalOpen}>
        <DialogContent className="!w-[1280px] !max-w-[98vw] max-h-[84vh] p-0 overflow-hidden rounded-2xl border-0 shadow-2xl flex flex-col">
          <div className="bg-white flex flex-col min-h-0 max-h-[84vh]">
            <DialogHeader className="px-6 py-5 border-b border-slate-100 flex flex-row items-start justify-between bg-white shrink-0 gap-4">
              <div className="space-y-3 min-w-0">
                <DialogTitle className="text-[28px] leading-tight font-semibold tracking-tight text-slate-900">
                  {t("fieldFix.vinDataPreviewTitle")}
                </DialogTitle>
                <div className="space-y-1">
                  <h4 className="text-sm font-semibold text-[#364153]">{t("fieldFix.vinListSubtitle")}</h4>
                  <p className="text-xs font-medium text-slate-500">{t("fieldFix.vinListHelp")}</p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setVinModalOpen(false)} className="h-8 w-8 p-0 rounded-full hover:bg-slate-100 shrink-0">
                <X className="h-4 w-4" />
              </Button>
            </DialogHeader>

            <div className="px-6 py-5 overflow-y-auto flex-1 min-h-0">
              <div className="flex flex-col gap-3 mb-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="relative w-full lg:max-w-[320px]">
                  <span className="pointer-events-none absolute left-3 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center text-slate-400">
                    <Search className="h-4 w-4" />
                  </span>
                  <input
                    type="text"
                    placeholder={t("fieldFix.phSearchVin")}
                    value={vinSearchQuery}
                    onChange={(e) => setVinSearchQuery(e.target.value)}
                    className="h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] py-2 pl-9 pr-3 text-sm font-medium leading-5 text-[#475467] placeholder:font-medium placeholder:leading-5 placeholder:text-[#9CA3AF] focus:border-[#E5E7EB] focus:bg-white focus:outline-none focus:ring-0"
                  />
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Popover open={isVinDatePopoverOpen} onOpenChange={setIsVinDatePopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 min-w-[240px] justify-start gap-2 rounded-lg border border-slate-200 bg-white px-3 text-left shadow-sm hover:bg-slate-50 text-sm font-medium"
                      >
                        <CalendarIcon className="h-4 w-4 text-slate-400" />
                        <span className={cn("text-sm font-medium", formatDateRangeLabel(vinDateRange) ? "text-slate-700" : "text-slate-400")}>
                          {formatDateRangeLabel(vinDateRange) || t("fieldFix.dateRangePlaceholder")}
                        </span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      sideOffset={8}
                      avoidCollisions={false}
                      className="z-[1200] w-[288px] max-w-[calc(100vw-1.5rem)] !max-h-none overflow-visible p-0 rounded-xl border border-slate-200 bg-white shadow-lg"
                    >
                      <Calendar
                        mode="range"
                        defaultMonth={vinDateRange.from ?? vinDateRange.to ?? new Date()}
                        selected={{ from: vinDateRange.from, to: vinDateRange.to }}
                        onSelect={(range) => {
                          setVinDateRange(range || {});
                          if (range?.from && range?.to) {
                            setIsVinDatePopoverOpen(false);
                          }
                        }}
                        initialFocus
                        className="p-3"
                      />
                      <div className="flex items-center justify-center border-t border-slate-100 py-2.5">
                        <Button
                          type="button"
                          variant="ghost"
                          className="create-field-fix-next-button h-9 px-5"
                          onClick={() => {
                            setVinDateRange({});
                            setIsVinDatePopoverOpen(false);
                            setVinShowInvalidOnly(false);
                          }}
                        >
                          {t("notifications.common.clear")}
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>

                  <Button
                    type="button"
                    variant={vinShowInvalidOnly ? "default" : "outline"}
                    disabled={invalidVinFilterCount === 0}
                    className={cn(
                      "h-10 min-w-[132px] rounded-lg px-4 text-sm font-semibold",
                      vinShowInvalidOnly
                        ? "bg-[#D80C0C] text-white hover:bg-[#B80000]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    )}
                    onClick={() => {
                      setVinShowInvalidOnly((prev) => !prev);
                      setVinPage(1);
                    }}
                  >
                    {t("fieldFix.filterInvalidOnly")} ({invalidVinFilterCount.toLocaleString()})
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    className="create-field-fix-next-button"
                    onClick={() => {
                      setVinSearchQuery("");
                      setVinDateRange({});
                      setIsVinDatePopoverOpen(false);
                      setVinShowInvalidOnly(false);
                    }}
                  >
                    {t("notifications.common.clear")}
                  </Button>
                </div>
              </div>

              <div className="min-w-0 max-w-full overflow-x-auto rounded-xl border border-slate-200 shadow-sm bg-white">
                <Table variant="data" withScrollContainer={false}>
                  <TableHeader>
                    <TableRow className="h-12 border-0 hover:bg-transparent">
                      <TableHead className="w-12 pl-6 text-xs font-medium text-[#6A7282]">{t("fieldFix.thNo")}</TableHead>
                      <TableHead className="text-xs font-medium text-[#6A7282]">{t("fieldFix.thType")}</TableHead>
                      <TableHead className="text-xs font-medium text-[#6A7282]">{t("fieldFix.thVin")}</TableHead>
                      <TableHead className="text-xs font-medium text-[#6A7282]">{t("fieldFix.thProductionDate")}</TableHead>
                      <TableHead className="pr-6 text-xs font-medium text-[#6A7282]">{t("fieldFix.thCountry")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedVinRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-sm text-slate-500 py-10">
                          {filteredVinDisplayRows.length === 0 && consolidatedVinDisplayRows.length > 0
                            ? t("fieldFix.noVinMatchFilters")
                            : t("fieldFix.noVinStep2")}
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedVinRows.map((row: any, i: number) => (
                          <TableRow
                            key={`${row.vin}-${i}`}
                            className={cn(
                              "h-12 border-t border-[#E7E7E7] transition-colors hover:bg-[#F5F6F8]",
                              row.formatValid ? "" : "bg-red-50/40"
                            )}
                          >
                            <TableCell className="text-[11px] font-bold text-slate-400 pl-6 leading-none">
                              {vinStartIndex + i + 1}
                            </TableCell>
                            <TableCell className="text-[11px] font-bold text-slate-700 leading-none">{row.type ?? "—"}</TableCell>
                            <TableCell className="font-mono text-[12px] font-bold text-[#D80C0C] tracking-tight leading-none">
                              {row.vin}
                            </TableCell>
                            <TableCell className="text-[11px] font-semibold text-slate-600 leading-none">
                              {formatProductionDateDdMmYyyy(row.production_date)}
                            </TableCell>
                            <TableCell className="text-[11px] font-semibold text-slate-800 pr-6 leading-none">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                                <span className="truncate">{row.country ?? "—"}</span>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                    )}
                  </TableBody>
                </Table>
              </div>

              <div className="mt-4 flex flex-col gap-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between">
                <span>{t("fieldFix.showingResults", { end: vinEndIndex, total: filteredVinDisplayRows.length })}</span>
                <div className="flex items-center justify-end gap-2">
                  <div className="flex h-8 min-w-8 items-center justify-center rounded-md border border-slate-200 bg-white px-2 text-sm font-medium text-slate-700">
                    {vinPage}
                  </div>
                  <span className="text-sm text-slate-500">{t("fieldFix.ofPages", { total: vinTotalPages })}</span>
                  <div className="flex overflow-hidden rounded-md border border-slate-200 bg-white">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 rounded-none border-r border-slate-200 p-0 hover:bg-slate-50"
                      disabled={vinPage === 1}
                      onClick={() => setVinPage((prev: number) => Math.max(1, prev - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 rounded-none p-0 hover:bg-slate-50"
                      disabled={vinPage === vinTotalPages}
                      onClick={() => setVinPage((prev: number) => Math.min(vinTotalPages, prev + 1))}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Kit Parts Preview Modal */}
      <Dialog open={kitPartsPreviewOpen} onOpenChange={setKitPartsPreviewOpen}>
        <DialogContent className="max-w-6xl max-h-[76vh] p-0 overflow-hidden rounded-2xl border-0 shadow-2xl flex flex-col sm:max-w-6xl">
          <div className="bg-white flex flex-col h-full">
            <DialogHeader className="px-5 py-4 border-b border-slate-100 flex flex-row items-center justify-between bg-white sticky top-0 z-10">
              <div className="space-y-0.5">
                <DialogTitle className="text-base font-medium tracking-tight text-slate-900">{t("fieldFix.kitPartsPreviewTitle")}</DialogTitle>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setKitPartsPreviewOpen(false)} className="h-7 w-7 p-0 rounded-full hover:bg-slate-100">
                <X className="h-4 w-4" />
              </Button>
            </DialogHeader>

            <div className="px-5 py-4 flex-1 overflow-y-auto">
              <h4 className="text-sm font-medium text-[#364153] tracking-tight mb-4">{t("fieldFix.kitPartList")}</h4>

              <div className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-slate-200 shadow-sm bg-white">
                <Table variant="data" withScrollContainer={false}>
                  <TableHeader>
                    <TableRow className="h-10 border-0 hover:bg-transparent">
                      <TableHead className="w-12 pl-4" />
                      <TableHead className="w-40 text-xs font-medium text-[#6A7282]">{t("fieldFix.thKitPartNumber")}</TableHead>
                      <TableHead className="text-xs font-medium text-[#6A7282]">{t("fieldFix.thDescription")}</TableHead>
                      <TableHead className="w-24 text-center text-xs font-medium text-[#6A7282]">{t("fieldFix.thUnits")}</TableHead>
                      <TableHead className="w-28 text-center text-xs font-medium text-[#6A7282]">{t("fieldFix.thOrderType")}</TableHead>
                      <TableHead className="w-24 text-xs font-medium text-[#6A7282]">{t("fieldFix.thSource")}</TableHead>
                      <TableHead className="w-24 pr-6 text-right text-xs font-medium text-[#6A7282]">{t("fieldFix.thNoOfParts")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {formData.kitParts && formData.kitParts.slice((kitPartsPage - 1) * KIT_PARTS_PER_PAGE, kitPartsPage * KIT_PARTS_PER_PAGE).map((kitPart: KitPart, index: number) => (
                      <React.Fragment key={kitPart.id || index}>
                        <TableRow className={cn("h-14 border-b border-[#E7E7E7] border-l-[3px] transition-colors", kitPart.isExpanded ? "border-l-[#D80C0C] bg-[#FFF5F5]" : "border-l-transparent hover:bg-[#F5F6F8]")}>
                          <TableCell className="pl-4">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 w-6 p-0 text-slate-400 hover:text-[#D80C0C]"
                              onClick={() => {
                                const updated = [...(formData.kitParts || [])];
                                const actualIndex = (kitPartsPage - 1) * KIT_PARTS_PER_PAGE + index;
                                if (updated[actualIndex]) {
                                  updated[actualIndex] = { ...updated[actualIndex], isExpanded: !updated[actualIndex].isExpanded };
                                  setFormData({ ...formData, kitParts: updated });
                                }
                              }}
                            >
                              {kitPart.isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </Button>
                          </TableCell>
                          <TableCell className="font-mono text-xs font-bold text-slate-700">{kitPart.kitPartNumber}</TableCell>
                          <TableCell className="text-xs font-medium text-slate-600">{kitPart.descriptionEN}</TableCell>
                          <TableCell className="text-xs font-bold text-slate-700 text-center">{kitPart.noOfUnits}</TableCell>
                          <TableCell className="text-center">
                            <span className={cn("text-[9px] font-bold px-2 py-0.5 rounded border inline-block min-w-[60px]",
                              (kitPart.orderType === "Billable")
                                ? "bg-slate-200 text-slate-700 border-slate-300"
                                : "bg-blue-100 text-blue-700 border-blue-200")}>
                              {kitPart.orderType}
                            </span>
                          </TableCell>
                          <TableCell className="text-xs font-medium text-slate-500">{kitPart.sourceOfSupply}</TableCell>
                          <TableCell className="text-xs font-bold text-slate-700 text-right pr-6">{kitPart.childParts?.length || 0}</TableCell>
                        </TableRow>

                        {kitPart.isExpanded && kitPart.childParts && kitPart.childParts.length > 0 && (
                          <TableRow className="border-b border-[#E7E7E7] bg-[#FAFAFA]">
                            <TableCell colSpan={7} className="p-0">
                              <div className="py-2 pl-12 pr-4">
                                <div className="min-w-0 max-w-full overflow-x-auto rounded-md border border-[#E7E7E7] bg-white">
                                  <Table variant="data" className="w-full" withScrollContainer={false}>
                                    <TableHeader>
                                      <TableRow className="h-8 border-0 hover:bg-transparent">
                                        <TableHead className="h-8 w-[160px] pl-4 text-xs font-medium text-[#6A7282]">{t("fieldFix.partsThPartNumber")}</TableHead>
                                        <TableHead className="h-8 text-xs font-medium text-[#6A7282]">{t("fieldFix.thDescription")}</TableHead>
                                        <TableHead className="h-8 w-[96px] text-center text-xs font-medium text-[#6A7282]">{t("fieldFix.thUnits")}</TableHead>
                                        <TableHead className="w-[112px]" />
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {kitPart.childParts.map((child: ChildPart, cIndex: number) => (
                                        <TableRow key={cIndex} className="h-9 border-b border-[#E7E7E7] last:border-0 hover:bg-[#F5F6F8]">
                                          <TableCell className="font-mono text-[11px] font-bold text-slate-600 pl-4 py-1">{child.partNumber}</TableCell>
                                          <TableCell className="text-[11px] font-medium text-slate-600 py-1">{child.description}</TableCell>
                                          <TableCell className="text-[11px] font-bold text-slate-600 text-center py-1">{child.quantity}</TableCell>
                                          <TableCell></TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                </div>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination */}
              {formData.kitParts && formData.kitParts.length > KIT_PARTS_PER_PAGE && (
                <div className="mt-8 flex items-center justify-between">
                  <p className="text-[11px] font-medium text-slate-500">
                    {t("fieldFix.kitShowingCount", {
                      shown: Math.min(
                        KIT_PARTS_PER_PAGE,
                        formData.kitParts.length - (kitPartsPage - 1) * KIT_PARTS_PER_PAGE
                      ),
                      total: formData.kitParts.length,
                    })}
                  </p>
                  <div className="flex items-center gap-3">
                    <div className="h-8 w-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-xs font-bold text-slate-700">
                      {kitPartsPage}
                    </div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest leading-none">
                      {t("fieldFix.kitPageOfTotal", {
                        pages: Math.ceil(formData.kitParts.length / KIT_PARTS_PER_PAGE),
                      })}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 border border-slate-200 rounded-md hover:bg-slate-50 bg-white"
                        disabled={kitPartsPage === 1}
                        onClick={() => setKitPartsPage((prev: number) => prev - 1)}
                      >
                        <ChevronLeft className="h-4 w-4 text-slate-500" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 border border-slate-200 rounded-md hover:bg-slate-50 bg-white"
                        disabled={kitPartsPage === Math.ceil(formData.kitParts.length / KIT_PARTS_PER_PAGE)}
                        onClick={() => setKitPartsPage((prev: number) => prev + 1)}
                      >
                        <ChevronRight className="h-4 w-4 text-slate-500" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={isAddPartOpen} onOpenChange={setIsAddPartOpen}>
        <DialogContent className="create-field-fix-add-part-dialog sm:max-w-[860px]">
          <DialogHeader className="create-field-fix-add-part-header">
            <DialogTitle className="create-field-fix-add-part-title">{t("fieldFix.addPartTitle")}</DialogTitle>
            <button
              type="button"
              className="create-field-fix-add-part-close"
              onClick={() => setIsAddPartOpen(false)}
              aria-label={t("fieldFix.closeAddPartAria")}
            >
              <X className="h-4 w-4" />
            </button>
          </DialogHeader>
          <div className="create-field-fix-add-part-body">
            <div className="create-field-fix-add-part-grid">
              <div className="space-y-2">
                <Label className="create-field-fix-add-part-label">
                  {t("fieldFix.labelPartNumberRequired")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  className="create-field-fix-add-part-input"
                  value={newPart.kitPartNumber}
                  onChange={(e) => setNewPart({ ...newPart, kitPartNumber: e.target.value })}
                  placeholder={t("fieldFix.phPartNumberExample")}
                />
              </div>
              <div className="space-y-2">
                <Label className="create-field-fix-add-part-label">
                  {t("fieldFix.labelFfUnits")} <span className="text-red-500">*</span>
                </Label>
                <Input
                  className="create-field-fix-add-part-input"
                  type="number"
                  min="1"
                  value={newPart.noOfUnits}
                  onChange={(e) => setNewPart({ ...newPart, noOfUnits: parseInt(e.target.value) || 1 })}
                />
              </div>
              <div className="space-y-2">
                <Label className="create-field-fix-add-part-label">
                  {t("fieldFix.labelOrderType")} <span className="text-red-500">*</span>
                </Label>
                <Select
                  value={newPart.orderType}
                  onValueChange={(v: "FOC" | "Billable") => setNewPart({ ...newPart, orderType: v })}
                >
                  <SelectTrigger className="create-field-fix-add-part-input text-[#364153]">
                    <SelectValue placeholder={t("fieldFix.phSelectOption")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="FOC" className="text-[#364153]">{t("fieldFix.orderFOC")}</SelectItem>
                    <SelectItem value="Billable" className="text-[#364153]">{t("fieldFix.orderBillable")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label className="create-field-fix-add-part-label">
                  {t("fieldFix.labelSource")} <span className="text-red-500">*</span>
                </Label>
                <Select
                  value={newPart.sourceOfSupply || "Local"}
                  onValueChange={(value) => setNewPart({ ...newPart, sourceOfSupply: value })}
                >
                  <SelectTrigger className="create-field-fix-add-part-input text-[#364153]">
                    <SelectValue placeholder={t("fieldFix.phSelectOption")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Local" className="text-[#364153]">{t("fieldFix.sourceLocal")}</SelectItem>
                    <SelectItem value="Direct" className="text-[#364153]">{t("fieldFix.sourceDirect")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label className="create-field-fix-add-part-label">
                {t("fieldFix.labelPartDescription")} <span className="text-red-500">*</span>
              </Label>
              <Textarea
                className="create-field-fix-add-part-textarea"
                value={newPart.descriptionEN}
                onChange={(e) => setNewPart({ ...newPart, descriptionEN: e.target.value })}
                placeholder={t("fieldFix.phPartDescription")}
              />
            </div>
          </div>
          <div className="create-field-fix-add-part-footer">
            <Button
              type="button"
              variant="ghost"
              className="create-field-fix-red-outline-button h-10 px-6 font-semibold"
              onClick={handleAddPart}
            >
              <Plus className="h-4 w-4" />
              {t("fieldFix.addPartButton")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div >
  );
}
