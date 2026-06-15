import React, { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import { api, Country, VehicleModel, WscMarketBucket } from "../../../lib/api";
import { Button } from "../../../app/components/ui/button";
import { Input } from "../../../app/components/ui/input";
import { Label } from "../../../app/components/ui/label";
import { Badge } from "../../../app/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "../../../app/components/ui/popover";
import { Calendar } from "../../../app/components/ui/calendar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../../app/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../../app/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../../../app/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "../../../app/components/ui/sheet";
import {
    Loader2, CheckCircle2, Check, X, Plus, ChevronDown, ChevronRight,
    Eye, Sparkles, Layers, Info, ChevronLeft, Edit,
    RefreshCw, Calendar as CalendarIcon, SlidersHorizontal, Trash2
} from "lucide-react";
import "./CodeGenerationList.css";
import { cn } from "../../../app/components/ui/utils";
import { tagWscChipClass } from "../../../app/components/tagPalette";
import { CG_GREEN_OUTLINE_BTN, CG_RED_TINT_BTN } from "../utils/constants";
import { KitPartPreviewDialog } from "../components/KitPartPreviewDialog";
import {
    mergeWscBucketsFromApi,
    representativeCountryIdsForBucketCodes,
    formatCountryNamesForWscUi,
    formatCountryColumnDisplay,
    wscBucketCodesFromWscCodesJson,
} from "../utils/brdWscMarkets";
import { D2SPreviewModal } from "../../../app/components/D2SPreviewModal";
import { FormField } from "../../../app/components/field-fix";
import { WscMarketBucketPopover } from "../components/WscMarketBucketPopover";
import { SegmentRegionReadonlyCards } from "../components/SegmentRegionReadonlyCards";
import DropdownSelect, { MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS } from "../../../components/common/DropdownSelect";
import { validateKitPartForSave } from "../utils/kitPartValidation";
import { navigateToCftEditor } from "../utils/cftEditorNavigation";
import { getKitPartDisplayDescription } from "../utils/kitPartDisplay";
import { useTranslation } from "react-i18next";

// Definitions matching the images
interface ChildPart {
    id: string;
    partNumber: string;
    description: string;
    quantity: number;
}

interface MaterialDescription {
    id: string;
    description_en: string;
    description_ja: string;
    hinmoku_code: string;
}

interface KitPart {
    id: string;
    orderType: "FOC" | "Billable";
    kitPartNumber: string;
    descriptionEN: string;
    descriptionJAP: string;
    materialDescriptionId?: string;
    sourceOfSupply: string;
    noOfUnits: number;
    childParts: ChildPart[];
    isExpanded: boolean;
}

interface WscCode {
    region_id: string;
    region_code: string;
    region_name: string;
    wsc_code: string;
    wsc_bucket_code?: string;
    wsc_market_bucket_id?: string;
    subtext?: string;
}

function parseWscCodesForList(record: any): Array<{ wsc_code?: string }> {
    let arr = record?.wsc_codes;
    if (typeof arr === "string") {
        try {
            arr = JSON.parse(arr);
        } catch {
            arr = [];
        }
    }
    const normalized = Array.isArray(arr) ? arr : [];
    if (normalized.length > 0) return normalized;
    const single = String(record?.wsc_code || "").trim();
    return single ? [{ wsc_code: single }] : [];
}

/** Match Mapping module DropdownSelect trigger overrides (create form + modals). */
const CG_CREATE_DROPDOWN_TRIGGER_EXTRA =
    "h-11 border-[#EAECF0] focus:border-[#D0D5DD] focus:ring-[#D0D5DD]/20";

export function CodeGenerationListPage() {
    const { t } = useTranslation();
    // Navigation & Modal State
    const navigate = useNavigate();

    const [detailModalOpen, setDetailModalOpen] = useState(false);
    const [selectedDetailRecord, setSelectedDetailRecord] = useState<any>(null);
    const [kitPartPreviewOpen, setKitPartPreviewOpen] = useState(false);
    const [kitPartPreview, setKitPartPreview] = useState<KitPart | null>(null);
    const [expandedDetailParts, setExpandedDetailParts] = useState<Record<number, boolean>>({});
    const [wscBucketPopoverOpen, setWscBucketPopoverOpen] = useState(false);
    const [d2sModalOpen, setD2sModalOpen] = useState(false);
    const [selectedCftForD2s, setSelectedCftForD2s] = useState<string>("");

    // Form State
    const [cftNumber, setCftNumber] = useState("");
    const [vehicleModelId, setVehicleModelId] = useState("");
    const [segmentCode, setSegmentCode] = useState("");
    const [accountingOrder, setAccountingOrder] = useState("");
    const [campaignType, setCampaignType] = useState<"Service" | "Recall" | "FBR">("Service");
    const [selectedWscBucketCodes, setSelectedWscBucketCodes] = useState<string[]>([]);
    const [mappedRegions, setMappedRegions] = useState<any[]>([]);
    const [wscCodes, setWscCodes] = useState<WscCode[]>([]);
    const [kitParts, setKitParts] = useState<KitPart[]>([]);
    const [noPartDetailsRequired, setNoPartDetailsRequired] = useState(false);
    const [createKitPartModalOpen, setCreateKitPartModalOpen] = useState(false);

    // Create Kit Part modal state (Figma: Create Kit Part dialog)
    const [newKitPartDescEn, setNewKitPartDescEn] = useState("");
    const [newKitPartDescJp, setNewKitPartDescJp] = useState("");
    const [newKitPartUnits, setNewKitPartUnits] = useState(1);
    const [newKitPartOrderType, setNewKitPartOrderType] = useState<"FOC" | "Billable">("FOC");
    const [newKitPartSource, setNewKitPartSource] = useState("");
    const [newKitPartChildParts, setNewKitPartChildParts] = useState<ChildPart[]>([]);
    const [newKitPartGeneratedNumber, setNewKitPartGeneratedNumber] = useState("");
    const [newKitPartMaterialId, setNewKitPartMaterialId] = useState<string>("");

    // D2S and Code State
    const [countryOfOrigin, setCountryOfOrigin] = useState<string>("");
    const [seihinCode, setSeihinCode] = useState<string>("");
    const [hanbaiCode, setHanbaiCode] = useState<string>("");
    const [hinmokuCode, setHinmokuCode] = useState<string>("");
    const [yukenCode] = useState<string>("00");

    // Master Data
    const [countries, setCountries] = useState<Country[]>([]);
    const [wscMarketBuckets, setWscMarketBuckets] = useState<WscMarketBucket[]>([]);
    const [vehicleModels, setVehicleModels] = useState<VehicleModel[]>([]);
    const [materialDescriptions, setMaterialDescriptions] = useState<MaterialDescription[]>([]);
    const [allCftRecords, setAllCftRecords] = useState<any[]>([]);
    const [generating, setGenerating] = useState(false);

    // List filters & pagination (Figma: search, date range, column filters, pagination)
    const [searchByCft, setSearchByCft] = useState("");
    const [dateRange, setDateRange] = useState<{ from?: Date; to?: Date }>({});
    const [isDatePopoverOpen, setIsDatePopoverOpen] = useState(false);
    const [filterD2s, setFilterD2s] = useState<"all" | "synced" | "pending">("all");
    const [filterWscQuery, setFilterWscQuery] = useState("");
    const [filterKitPartQuery, setFilterKitPartQuery] = useState("");
    const [filterKitQtyMin, setFilterKitQtyMin] = useState<string>("");
    const [filterKitQtyMax, setFilterKitQtyMax] = useState<string>("");
    const [filterAccountingQuery, setFilterAccountingQuery] = useState("");
    const [filterSegmentQuery, setFilterSegmentQuery] = useState("");
    const [filterCountryIds, setFilterCountryIds] = useState<string[]>([]);
    const [filterCountrySearch, setFilterCountrySearch] = useState("");
    const [filterModelIds, setFilterModelIds] = useState<string[]>([]);
    const [openFilterColumn, setOpenFilterColumn] = useState<string | null>(null);
    const [listPage, setListPage] = useState(1);
    const listPageSize = 10;
    const [globalFilterOpen, setGlobalFilterOpen] = useState(false);
    const [filterModelSearch, setFilterModelSearch] = useState("");
    const [viewCountriesFor, setViewCountriesFor] = useState<{
        cft: string;
        names: string[];
    } | null>(null);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [c, m, cftRecords, descriptions, buckets] = await Promise.all([
                    api.master.getCountries(),
                    api.master.getVehicleModels(),
                    api.masterCft.getAll(),
                    api.masterCft.getMaterialDescriptions(),
                    api.master.getWscMarketBuckets().catch(() => [] as WscMarketBucket[]),
                ]);
                setCountries(c);
                setWscMarketBuckets(Array.isArray(buckets) ? buckets : []);
                setVehicleModels(m);
                setAllCftRecords(cftRecords);
                setMaterialDescriptions(descriptions);
            } catch (error) {
                console.error("Failed to fetch master data", error);
            }
        };
        fetchData();
    }, []);

    const displayWscBuckets = useMemo(
        () => mergeWscBucketsFromApi(wscMarketBuckets),
        [wscMarketBuckets]
    );

    const materialDescriptionOptions = useMemo(
        () => materialDescriptions.map((d) => ({
            value: d.id,
            label: d.description_en,
        })),
        [materialDescriptions]
    );

    const representativeCountryIds = useMemo(
        () => representativeCountryIdsForBucketCodes(selectedWscBucketCodes, countries, displayWscBuckets),
        [selectedWscBucketCodes, countries, displayWscBuckets]
    );

    useEffect(() => {
        const calculateOrigin = async () => {
            if (representativeCountryIds.length === 0) {
                setCountryOfOrigin("");
                return;
            }
            try {
                const result = await api.masterCft.calculateCountryOfOrigin(representativeCountryIds);
                setCountryOfOrigin(result.country_of_origin);
            } catch (error) {
                console.error("Failed to calculate country of origin", error);
            }
        };
        calculateOrigin();
    }, [representativeCountryIds]);

    // Get Seihin and Hanbai codes when vehicle model changes
    useEffect(() => {
        const fetchCodes = async () => {
            if (!vehicleModelId) {
                setSeihinCode("");
                setHanbaiCode("");
                setSegmentCode("");
                return;
            }
            try {
                const [seihinResult, hanbaiResult] = await Promise.all([
                    api.masterCft.getSeihinCode(vehicleModelId),
                    api.masterCft.getHanbaiCode(vehicleModelId)
                ]);
                const seihin = seihinResult.seihin_code || "";
                setSeihinCode(seihin);
                setHanbaiCode(hanbaiResult.hanbai_code || "");
                // Segment code is first two digits/letters of seihin code only
                setSegmentCode(seihin.slice(0, 2));
            } catch (error) {
                console.error("Failed to fetch vehicle model codes", error);
            }
        };
        fetchCodes();
    }, [vehicleModelId]);

    useEffect(() => {
        const updateRegions = async () => {
            if (representativeCountryIds.length === 0) {
                setMappedRegions([]);
                return;
            }
            try {
                const regionsRes = await api.masterCft.getRegionsFromCountries(representativeCountryIds);
                setMappedRegions(regionsRes.regions);
            } catch (error) {
                console.error("Failed to update regions", error);
            }
        };
        updateRegions();
    }, [representativeCountryIds]);

    const wscBucketCoverageChips = useMemo(
        () =>
            selectedWscBucketCodes
                .map((code) => {
                    const b = displayWscBuckets.find((x) => x.code === code);
                    return b ? { id: b.code, name: b.name, code: b.code } : null;
                })
                .filter((x): x is { id: string; name: string; code: string } => x != null),
        [selectedWscBucketCodes, displayWscBuckets]
    );

    const resetForm = () => {
        setCftNumber("");
        setVehicleModelId("");
        setSegmentCode("");
        setAccountingOrder("");
        setSelectedWscBucketCodes([]);
        setMappedRegions([]);
        setWscCodes([]);
        setCountryOfOrigin("");
        setSeihinCode("");
        setHanbaiCode("");
        setHinmokuCode("");
        setKitParts([]);
    };

    const handleWscBucketToggle = (bucketCode: string) => {
        setSelectedWscBucketCodes((prev: string[]) =>
            prev.includes(bucketCode)
                ? prev.filter((c: string) => c !== bucketCode)
                : [...prev, bucketCode]
        );
    };

    const handleGenerateCodes = async () => {
        if (!cftNumber || selectedWscBucketCodes.length === 0 || !vehicleModelId) {
            alert("Please enter CFT Number, select at least one WSC market, and Vehicle Model");
            return;
        }
        setGenerating(true);
        try {
            const wscRes = await api.masterCft.generateWscCodes(
                { wscBucketCodes: selectedWscBucketCodes },
                campaignType ?? "Service"
            );

            const mappedWscCodes = wscRes.wsc_codes.map((w: WscCode) => {
                const b = displayWscBuckets.find((x) => x.code === w.wsc_bucket_code);
                const subtext = b ? `${b.code} — ${b.name}` : w.region_name || "";
                return { ...w, subtext };
            });
            setWscCodes(mappedWscCodes);

            const updatedParts = await Promise.all(
                kitParts.map(async (part: KitPart, index: number) => {
                    const kitRes = await api.masterCft.generateKitPartNumber(vehicleModelId, index);
                    return { ...part, kitPartNumber: kitRes.kit_part_number };
                })
            );
            setKitParts(updatedParts);

            const accRes = await api.masterCft.generateAccountingOrder(segmentCode, cftNumber);
            setAccountingOrder(accRes.accounting_order);
        } catch (error: any) {
            console.error("Generation failed:", error);
            alert(`Generation failed: ${error.message || 'Unknown error'}`);
        }
        setGenerating(false);
    };

    const handleSave = async () => {
        if (!cftNumber) return;
        if (!noPartDetailsRequired) {
            if (kitParts.length === 0) {
                toast.error(
                    'Add at least one complete kit part, or check "No part details required in this Field Fix".'
                );
                return;
            }
            for (const kp of kitParts) {
                const v = validateKitPartForSave(kp);
                if (!v.ok) {
                    toast.error(v.message ?? "Complete all kit parts before saving.");
                    return;
                }
            }
        }
        try {
            await api.masterCft.save({
                cft_number: cftNumber,
                wsc_code: wscCodes[0]?.wsc_code || null,
                kit_part_number: kitParts[0]?.kitPartNumber || null,
                mftbc_accounting_order: accountingOrder,
                region_id: mappedRegions[0]?.id || null,
                vehicle_model_id: vehicleModelId,
                campaign_type: campaignType,
                segment_code: segmentCode,
                countries: representativeCountryIds
                    .map((id: string) => countries.find((c: Country) => c.id === id)?.name)
                    .filter(Boolean)
                    .join(", "),
                parts_json: kitParts,
                country_ids: representativeCountryIds,
                region_ids: mappedRegions.map((r: any) => r.id),
                wsc_codes: wscCodes,
                plant: '5758',
                valid_from_date: new Date().toISOString().split('T')[0],
                bom_usage: '3',
                psa_code: 'PSA_R_KITS',
                distribution_channel: 'FE',
                material_description_id: kitParts[0]?.materialDescriptionId || null,
                country_of_origin: countryOfOrigin,
                seihin_code: seihinCode,
                hanbai_code: hanbaiCode,
                hinmoku_code: hinmokuCode,
                yuken_code: yukenCode
            });
            const updatedRecords = await api.masterCft.getAll();
            setAllCftRecords(updatedRecords);
            navigate('/code-generation');
        } catch (error) {
            console.error("Save failed", error);
            alert("Save failed.");
        }
    };

    const handleOpenD2sPreview = (cftNumber: string) => {
        setSelectedCftForD2s(cftNumber);
        setD2sModalOpen(true);
    };

    const handleD2sSyncComplete = async () => {
        const updatedRecords = await api.masterCft.getAll();
        setAllCftRecords(updatedRecords);
    };

    const openCreateKitPartModal = () => {
        setNewKitPartDescEn("");
        setNewKitPartDescJp("");
        setNewKitPartUnits(1);
        setNewKitPartOrderType("FOC");
        setNewKitPartSource("");
        setNewKitPartChildParts([]);
        setNewKitPartGeneratedNumber("");
        setNewKitPartMaterialId("");
        setCreateKitPartModalOpen(true);
    };

    const handleGenerateNewKitPartNumber = async () => {
        if (!vehicleModelId) return;
        try {
            const kitRes = await api.masterCft.generateKitPartNumber(vehicleModelId, kitParts.length);
            setNewKitPartGeneratedNumber(kitRes.kit_part_number || `KP-${Date.now().toString(36).toUpperCase()}-FF`);
        } catch {
            setNewKitPartGeneratedNumber(`KP-${Date.now().toString(36).toUpperCase()}-FF`);
        }
    };

    const newKitPartModalValid = useMemo(() => {
        return validateKitPartForSave({
            kitPartNumber: newKitPartGeneratedNumber,
            materialDescriptionId: newKitPartMaterialId,
            descriptionEN: newKitPartDescEn,
            descriptionJAP: newKitPartDescJp,
            sourceOfSupply: newKitPartSource,
            childParts: newKitPartChildParts,
        }).ok;
    }, [
        newKitPartGeneratedNumber,
        newKitPartMaterialId,
        newKitPartDescEn,
        newKitPartDescJp,
        newKitPartSource,
        newKitPartChildParts,
    ]);

    const handleDoneCreateKitPart = () => {
        const selectedMat = materialDescriptions.find((d) => d.id === newKitPartMaterialId);
        const newPart: KitPart = {
            id: String(Date.now()),
            orderType: newKitPartOrderType,
            kitPartNumber: newKitPartGeneratedNumber.trim(),
            descriptionEN: (newKitPartDescEn || selectedMat?.description_en || "").trim(),
            descriptionJAP: (newKitPartDescJp || selectedMat?.description_ja || "").trim(),
            materialDescriptionId: newKitPartMaterialId || undefined,
            sourceOfSupply: newKitPartSource,
            noOfUnits: newKitPartUnits,
            childParts: newKitPartChildParts,
            isExpanded: false
        };
        const v = validateKitPartForSave(newPart);
        if (!v.ok) {
            toast.error(v.message ?? "Complete all required kit part fields.");
            return;
        }
        setKitParts((prev) => [...prev, newPart]);
        setCreateKitPartModalOpen(false);
    };

    const removeKitPart = (index: number) => {
        setKitParts((prev: KitPart[]) => prev.filter((_: unknown, i: number) => i !== index));
    };

    const handleLoadCftRecord = (record: any) => {
        navigateToCftEditor(navigate, record?.cft_number);
    };

    const handleViewDetail = (record: any) => {
        let enrichedWsc = parseWscCodesForList(record);
        const bucketCodesFromRecord = wscBucketCodesFromWscCodesJson(record.wsc_codes);
        if (Array.isArray(enrichedWsc)) {
            enrichedWsc = enrichedWsc.map((w: any) => {
                const b =
                    displayWscBuckets.find((x) => x.code === w.wsc_bucket_code) ||
                    displayWscBuckets.find((x) => x.id === w.wsc_market_bucket_id);
                if (b) return { ...w, subtext: `${b.code} — ${b.name}` };
                if (w.region_id && record.country_ids && Array.isArray(record.country_ids)) {
                    const regionCountryIds = countries
                        .filter((c: Country) => c.region_id === w.region_id && record.country_ids.includes(c.id))
                        .map((c: Country) => c.id);
                    const mappedNames = formatCountryNamesForWscUi(
                        regionCountryIds,
                        countries,
                        bucketCodesFromRecord
                    );
                    return { ...w, subtext: mappedNames };
                }
                return w;
            });
        }
        setSelectedDetailRecord({ ...record, wsc_codes: enrichedWsc });
        setExpandedDetailParts({});
        setDetailModalOpen(true);
    };

    const wscBucketTriggerSummary = useMemo(() => {
        if (selectedWscBucketCodes.length === 0) return "";
        const labels = selectedWscBucketCodes.map(
            (code) => displayWscBuckets.find((b) => b.code === code)?.code ?? code
        );
        if (labels.length <= 3) return labels.join(", ");
        return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
    }, [selectedWscBucketCodes, displayWscBuckets]);

    // Filter and paginate CFT records (Figma-aligned)
    const filteredRecords = React.useMemo(() => {
        let list = [...allCftRecords];
        const q = (searchByCft || "").trim().toLowerCase();
        if (q) list = list.filter((r: any) => String(r.cft_number || "").toLowerCase().includes(q));
        if (dateRange.from) list = list.filter((r: any) => {
            const d = r.created_at || r.valid_from_date;
            if (!d) return true;
            const dt = new Date(d);
            return dt >= dateRange.from!;
        });
        if (dateRange.to) list = list.filter((r: any) => {
            const d = r.created_at || r.valid_from_date;
            if (!d) return true;
            const dt = new Date(d);
            dt.setHours(23, 59, 59, 999);
            return dt <= dateRange.to!;
        });
        if (filterD2s === "synced") list = list.filter((r: any) => r.d2s_sync_status === "success");
        if (filterD2s === "pending") list = list.filter((r: any) => r.d2s_sync_status !== "success");
        if (filterWscQuery.trim()) {
            const wq = filterWscQuery.trim().toLowerCase();
            list = list.filter((r: any) => {
                const arr = parseWscCodesForList(r);
                return arr.some((w: any) => String(w.wsc_code || "").toLowerCase().includes(wq));
            });
        }
        if (filterKitPartQuery.trim()) {
            const kq = filterKitPartQuery.trim().toLowerCase();
            list = list.filter((r: any) => {
                const arr = r.parts_json ? (typeof r.parts_json === "string" ? JSON.parse(r.parts_json) : r.parts_json) : [];
                return arr.some((p: any) => String(p.kitPartNumber || "").toLowerCase().includes(kq));
            });
        }
        if (filterKitQtyMin !== "" || filterKitQtyMax !== "") {
            const min = filterKitQtyMin === "" ? -Infinity : Number(filterKitQtyMin);
            const max = filterKitQtyMax === "" ? Infinity : Number(filterKitQtyMax);
            list = list.filter((r: any) => {
                const arr = r.parts_json ? (typeof r.parts_json === "string" ? JSON.parse(r.parts_json) : r.parts_json) : [];
                const total = arr.reduce((s: number, p: any) => s + (Number(p.noOfUnits) || 0), 0);
                return total >= min && total <= max;
            });
        }
        if (filterAccountingQuery.trim()) {
            const aq = filterAccountingQuery.trim().toLowerCase();
            list = list.filter((r: any) => String(r.mftbc_accounting_order || "").toLowerCase().includes(aq));
        }
        if (filterSegmentQuery.trim()) {
            const sq = filterSegmentQuery.trim().toLowerCase();
            list = list.filter((r: any) => String(r.segment_code || "").toLowerCase().includes(sq));
        }
        if (filterCountryIds.length > 0) {
            list = list.filter((r: any) => {
                const ids = r.country_ids || (r.country_ids_json ? JSON.parse(r.country_ids_json) : []);
                return filterCountryIds.some((id) => (ids || []).includes(id));
            });
        }
        if (filterModelIds.length > 0) {
            list = list.filter((r: any) => filterModelIds.includes(r.vehicle_model_id || ""));
        }
        return list;
    }, [allCftRecords, searchByCft, dateRange, filterD2s, filterWscQuery, filterKitPartQuery, filterKitQtyMin, filterKitQtyMax, filterAccountingQuery, filterSegmentQuery, filterCountryIds, filterModelIds]);

    const totalFiltered = filteredRecords.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / listPageSize));
    const paginatedRecords = filteredRecords.slice((listPage - 1) * listPageSize, listPage * listPageSize);

    useEffect(() => {
        const tp = Math.max(1, Math.ceil(filteredRecords.length / listPageSize));
        setListPage((p) => (p > tp ? tp : p));
    }, [filteredRecords.length, listPageSize]);

    const clearAllFilters = () => {
        setSearchByCft("");
        setDateRange({});
        setFilterD2s("all");
        setFilterWscQuery("");
        setFilterKitPartQuery("");
        setFilterKitQtyMin("");
        setFilterKitQtyMax("");
        setFilterAccountingQuery("");
        setFilterSegmentQuery("");
        setFilterCountryIds([]);
        setFilterModelIds([]);
        setFilterCountrySearch("");
        setFilterModelSearch("");
        setOpenFilterColumn(null);
        setGlobalFilterOpen(false);
        setListPage(1);
    };

    const formatDateRange = () => {
        if (!dateRange.from && !dateRange.to) return "";
        const f = dateRange.from ? dateRange.from.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
        const t = dateRange.to ? dateRange.to.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "";
        return f && t ? `${f} - ${t}` : f || t;
    };

    /** D2S status: radios styled as checkboxes. !flex beats global label{display:block} from Common.css. */
    const renderD2sFilterRadios = (radioName: string) => (
        <div className="flex flex-col gap-2">
            {(["all", "synced", "pending"] as const).map((opt) => (
                <label
                    key={opt}
                    className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal"
                >
                    <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                        <input
                            type="radio"
                            name={radioName}
                            checked={filterD2s === opt}
                            onChange={() => setFilterD2s(opt)}
                            className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                        />
                        <Check
                            className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                            strokeWidth={3}
                            aria-hidden
                        />
                    </div>
                    <span className="text-sm leading-snug text-gray-700">
                        {opt === "all" ? "All" : opt === "synced" ? "Synced" : "Pending"}
                    </span>
                </label>
            ))}
        </div>
    );

    const renderColumnFilter = (columnId: string, title: string, children: React.ReactNode) => (
        <Popover
            open={openFilterColumn === columnId}
            onOpenChange={(open) => {
                setOpenFilterColumn(open ? columnId : null);
                if (open) setGlobalFilterOpen(false);
            }}
        >
            <PopoverTrigger asChild>
                <button type="button" className="cft-col-filter-trigger" aria-label={`Filter ${title}`}>
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
            </PopoverTrigger>
            <PopoverContent
                className="w-[260px] rounded-xl border border-[#E7E7E7] shadow-lg p-0 bg-white"
                align="start"
                sideOffset={8}
            >
                <div className="px-4 py-3 border-b border-[#E7E7E7]">
                    <p className="text-xs font-semibold text-[#364153]">{title}</p>
                </div>
                <div className="px-4 py-3">{children}</div>
                <div className="border-t border-[#E7E7E7] px-4 py-3 flex justify-end">
                    <Button
                        className={cn("h-9 px-4 rounded-lg", CG_RED_TINT_BTN)}
                        onClick={() => setOpenFilterColumn(null)}
                    >
                        Apply
                    </Button>
                </div>
            </PopoverContent>
        </Popover>
    );

    const renderList = () => (
        <div className="code-gen-list-container animate-in fade-in duration-300">
            <div className="cft-master-wrapper">
                <div className="cft-header-section">
                    <h1 className="cft-page-title">
                        {t("codeGeneration.listPageTitle")}
                        <span className="cft-record-count">{t("codeGeneration.listRecordCount", { count: totalFiltered })}</span>
                    </h1>
                    <button
                        type="button"
                        className="cft-new-button"
                        onClick={() => {
                            resetForm();
                            navigate("/code-generation/create");
                        }}
                    >
                        <Plus className="h-4 w-4 stroke-[2.5px]" />
                        {t("codeGeneration.listCreateNewCft")}
                    </button>
                </div>

                <div className="cft-controls">
                    <div className="cft-search-wrap">
                        <input
                            type="text"
                            className="cft-search-input"
                            placeholder={t("codeGeneration.listSearchCftPlaceholder")}
                            value={searchByCft}
                            onChange={(e) => setSearchByCft(e.target.value)}
                        />
                    </div>
                    <div className="cft-controls-right">
                        <Popover open={isDatePopoverOpen} onOpenChange={setIsDatePopoverOpen}>
                            <PopoverTrigger asChild>
                                <button type="button" className="cft-date-trigger">
                                    <CalendarIcon className="h-4 w-4 shrink-0 text-[#9ca3af]" />
                                    <span className={formatDateRange() ? "" : "cft-date-trigger-placeholder"}>
                                        {formatDateRange() || t("codeGeneration.listDateRangePlaceholder")}
                                    </span>
                                </button>
                            </PopoverTrigger>
                            <PopoverContent
                                align="end"
                                sideOffset={8}
                                avoidCollisions={false}
                                className="w-[288px] max-w-[calc(100vw-1.5rem)] !max-h-none overflow-visible p-0 rounded-xl border border-slate-200 bg-white shadow-lg"
                            >
                                <Calendar
                                    mode="range"
                                    defaultMonth={dateRange.from ?? dateRange.to ?? new Date()}
                                    selected={{ from: dateRange.from, to: dateRange.to }}
                                    onSelect={(range) => {
                                        setDateRange(range || {});
                                        if (range?.from && range?.to) {
                                            setIsDatePopoverOpen(false);
                                        }
                                    }}
                                    initialFocus
                                    className="p-3"
                                />
                                <div className="flex items-center justify-center border-t border-slate-100 py-2.5">
                                    <button
                                        type="button"
                                        className="text-sm font-medium text-[#D80C0C] hover:text-[#B0000C]"
                                        onClick={() => {
                                            setDateRange({});
                                            setIsDatePopoverOpen(false);
                                        }}
                                    >
                                        {t("codeGeneration.listClear")}
                                    </button>
                                </div>
                            </PopoverContent>
                        </Popover>

                        <Popover
                            open={globalFilterOpen}
                            onOpenChange={(open) => {
                                setGlobalFilterOpen(open);
                                if (open) setOpenFilterColumn(null);
                            }}
                        >
                            <PopoverTrigger asChild>
                                <button type="button" className="cft-icon-button" aria-label={t("codeGeneration.listFiltersAria")}>
                                    <SlidersHorizontal className="h-4 w-4" />
                                </button>
                            </PopoverTrigger>
                            <PopoverContent
                                align="end"
                                sideOffset={8}
                                className="w-[280px] rounded-xl border border-[#E7E7E7] shadow-lg p-0 bg-white"
                            >
                                <div className="px-4 py-3 border-b border-[#E7E7E7]">
                                    <p className="text-xs font-semibold text-[#364153]">{t("codeGeneration.listFilterD2sTitle")}</p>
                                </div>
                                <div className="px-4 py-3">{renderD2sFilterRadios("d2s-global")}</div>
                                <p className="cft-global-filter-hint px-4 pb-2">
                                    {t("codeGeneration.listFilterHint")}
                                </p>
                                <div className="border-t border-[#E7E7E7] px-4 py-3 flex justify-end">
                                    <Button
                                        className="h-9 px-4 rounded-lg !bg-[#D80C0C] !text-white hover:!bg-[#B0000C] font-semibold shadow-sm border-0"
                                        onClick={() => setGlobalFilterOpen(false)}
                                    >
                                        {t("codeGeneration.listDone")}
                                    </Button>
                                </div>
                            </PopoverContent>
                        </Popover>

                        <button type="button" className="cft-clear-button" onClick={clearAllFilters}>
                            {t("codeGeneration.listClear")}
                        </button>
                    </div>
                </div>

                <div className="cft-table-container">
                    <Table variant="data" className="cft-master-table">
                        <TableHeader>
                            <TableRow className="border-0 hover:bg-transparent">
                                <TableHead className="!h-auto">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThD2sSynced")}</span>
                                        {renderColumnFilter("d2s", t("codeGeneration.listFilterD2sTitle"), renderD2sFilterRadios("d2s-col"))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto">
                                    <span>{t("codeGeneration.listThCftNumber")}</span>
                                </TableHead>
                                <TableHead className="cft-th-wsc !h-auto">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThWscCode")}</span>
                                        {renderColumnFilter("wsc", t("codeGeneration.listThWscCode"), (
                                            <div className="relative">
                                                <Input
                                                    placeholder={t("codeGeneration.listFilterSearchPlaceholder")}
                                                    value={filterWscQuery}
                                                    onChange={(e) => setFilterWscQuery(e.target.value)}
                                                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThKitPartNumber")}</span>
                                        {renderColumnFilter("kitPart", t("codeGeneration.listThKitPartNumber"), (
                                            <div className="relative">
                                                <Input
                                                    placeholder={t("codeGeneration.listFilterSearchPlaceholder")}
                                                    value={filterKitPartQuery}
                                                    onChange={(e) => setFilterKitPartQuery(e.target.value)}
                                                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto cft-th-action">
                                    <div className="cft-th-inner justify-center w-full">
                                        <span>{t("codeGeneration.listThKitPartsQty")}</span>
                                        {renderColumnFilter("kitQty", t("codeGeneration.listThKitPartsQty"), (
                                            <div className="space-y-3">
                                                <div className="space-y-1.5">
                                                    <Label className="text-xs font-medium text-slate-600">{t("codeGeneration.listMinValue")}</Label>
                                                    <Input
                                                        type="number"
                                                        placeholder={t("codeGeneration.listMin")}
                                                        value={filterKitQtyMin}
                                                        onChange={(e) => setFilterKitQtyMin(e.target.value)}
                                                        className="h-10 rounded-lg border border-slate-200 bg-white text-sm"
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label className="text-xs font-medium text-slate-600">{t("codeGeneration.listMaxValue")}</Label>
                                                    <Input
                                                        type="number"
                                                        placeholder={t("codeGeneration.listMax")}
                                                        value={filterKitQtyMax}
                                                        onChange={(e) => setFilterKitQtyMax(e.target.value)}
                                                        className="h-10 rounded-lg border border-slate-200 bg-white text-sm"
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThAccountingOrder")}</span>
                                        {renderColumnFilter("accounting", t("codeGeneration.listThAccountingOrder"), (
                                            <div className="relative">
                                                <Input
                                                    placeholder={t("codeGeneration.listFilterSearchPlaceholder")}
                                                    value={filterAccountingQuery}
                                                    onChange={(e) => setFilterAccountingQuery(e.target.value)}
                                                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThSegment")}</span>
                                        {renderColumnFilter("segment", t("codeGeneration.listThSegment"), (
                                            <div className="relative">
                                                <Input
                                                    placeholder={t("codeGeneration.listFilterSearchPlaceholder")}
                                                    value={filterSegmentQuery}
                                                    onChange={(e) => setFilterSegmentQuery(e.target.value)}
                                                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]"
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto cft-th-country">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThCountry")}</span>
                                        {renderColumnFilter("country", t("codeGeneration.listThCountry"), (
                                            <div className="space-y-3">
                                                <div className="relative">
                                                    <Input
                                                        placeholder={t("codeGeneration.listFilterSearchPlaceholder")}
                                                        value={filterCountrySearch}
                                                        onChange={(e) => setFilterCountrySearch(e.target.value)}
                                                        className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]"
                                                    />
                                                </div>
                                                <div className="max-h-48 overflow-y-auto flex flex-col gap-2 pr-1 custom-scrollbar">
                                                    {countries
                                                        .filter(
                                                            (c) =>
                                                                c.name.toLowerCase().includes(filterCountrySearch.toLowerCase()) ||
                                                                c.code.toLowerCase().includes(filterCountrySearch.toLowerCase())
                                                        )
                                                        .map((c) => (
                                                            <label
                                                                key={c.id}
                                                                className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-lg py-1 font-normal transition-colors hover:bg-slate-50"
                                                            >
                                                                <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={filterCountryIds.includes(c.id)}
                                                                        onChange={(e) => {
                                                                            if (e.target.checked) {
                                                                                setFilterCountryIds([...filterCountryIds, c.id]);
                                                                            } else {
                                                                                setFilterCountryIds(filterCountryIds.filter((id) => id !== c.id));
                                                                            }
                                                                        }}
                                                                        className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                                                                    />
                                                                    <Check
                                                                        className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                                                                        strokeWidth={3}
                                                                        aria-hidden
                                                                    />
                                                                </div>
                                                                <span className="text-sm text-gray-700">
                                                                    {c.name} ({c.code})
                                                                </span>
                                                            </label>
                                                        ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto">
                                    <div className="cft-th-inner">
                                        <span>{t("codeGeneration.listThModel")}</span>
                                        {renderColumnFilter("model", t("codeGeneration.listThModel"), (
                                            <div className="space-y-3">
                                                <div className="relative">
                                                    <Input
                                                        placeholder={t("codeGeneration.listFilterSearchPlaceholder")}
                                                        value={filterModelSearch}
                                                        onChange={(e) => setFilterModelSearch(e.target.value)}
                                                        className="h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm focus:border-[#D80C0C]"
                                                    />
                                                </div>
                                                <div className="max-h-48 overflow-y-auto flex flex-col gap-2 pr-1 custom-scrollbar">
                                                    {vehicleModels
                                                        .filter(
                                                            (m: VehicleModel) =>
                                                                m.name.toLowerCase().includes(filterModelSearch.toLowerCase()) ||
                                                                String(m.model_code || "")
                                                                    .toLowerCase()
                                                                    .includes(filterModelSearch.toLowerCase())
                                                        )
                                                        .map((m: VehicleModel) => (
                                                            <label
                                                                key={m.id}
                                                                className="!mb-0 !flex w-full !cursor-pointer !items-center gap-3 rounded-lg py-1 font-normal transition-colors hover:bg-slate-50"
                                                            >
                                                                <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={filterModelIds.includes(m.id)}
                                                                        onChange={(e) =>
                                                                            setFilterModelIds((prev) =>
                                                                                e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                                                                            )
                                                                        }
                                                                        className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                                                                    />
                                                                    <Check
                                                                        className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                                                                        strokeWidth={3}
                                                                        aria-hidden
                                                                    />
                                                                </div>
                                                                <span className="text-sm text-gray-700">
                                                                    {m.name} ({m.model_code || "—"})
                                                                </span>
                                                            </label>
                                                        ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </TableHead>
                                <TableHead className="!h-auto cft-th-action">
                                    <span>{t("codeGeneration.listThAction")}</span>
                                </TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {paginatedRecords.length === 0 ? (
                                <TableRow className="border-0 hover:bg-transparent">
                                    <TableCell colSpan={10} className="!h-64 text-center text-slate-500 font-normal border-0">
                                        {t("codeGeneration.listNoResults")}
                                    </TableCell>
                                </TableRow>
                            ) : (
                                paginatedRecords.map((record: any) => {
                                    const wscCodesArr = parseWscCodesForList(record);
                                    const partsArr = record.parts_json
                                        ? typeof record.parts_json === "string"
                                            ? JSON.parse(record.parts_json)
                                            : record.parts_json
                                        : [];
                                    const kitPartNumber = partsArr[0]?.kitPartNumber || "—";
                                    const kitPartsQty = partsArr.reduce((s: number, p: any) => s + (Number(p.noOfUnits) || 0), 0);
                                    const modelName =
                                        vehicleModels.find((m: VehicleModel) => m.id === record.vehicle_model_id)?.name ||
                                        record.vehicle_model_id ||
                                        "—";
                                    const countryNames = formatCountryColumnDisplay(
                                        record.countries,
                                        record.country_ids,
                                        countries,
                                        record.wsc_codes
                                    );

                                    const isSynced = record.d2s_sync_status === "success";

                                    return (
                                        <TableRow key={record.cft_number} className="cft-data-row border-0">
                                            <TableCell className="!whitespace-normal">
                                                {isSynced ? (
                                                    <span className="cft-status-synced">
                                                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 stroke-[2.5px]" />
                                                        {t("codeGeneration.listStatusSynced")}
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        className="cft-status-sync-d2s"
                                                        onClick={() => handleOpenD2sPreview(record.cft_number)}
                                                    >
                                                        <RefreshCw className="h-3 w-3 shrink-0 stroke-[2.5px]" />
                                                        {t("codeGeneration.listSyncD2s")}
                                                    </button>
                                                )}
                                            </TableCell>
                                            <TableCell className="!whitespace-normal">{record.cft_number}</TableCell>
                                            <TableCell className="cft-td-wsc !whitespace-normal">
                                                <div className="cft-tag-wrap">
                                                    {wscCodesArr.map((w: any, idx: number) => (
                                                        <span key={idx} className={tagWscChipClass}>
                                                            {w.wsc_code}
                                                        </span>
                                                    ))}
                                                </div>
                                            </TableCell>
                                            <TableCell className="!whitespace-normal">{kitPartNumber}</TableCell>
                                            <TableCell className="cft-td-kit-qty">{kitPartsQty}</TableCell>
                                            <TableCell className="!whitespace-normal">
                                                {record.mftbc_accounting_order || "—"}
                                            </TableCell>
                                            <TableCell className="cft-td-center !whitespace-normal">
                                                <span className={tagWscChipClass}>{record.segment_code || "—"}</span>
                                            </TableCell>
                                            <TableCell className="cft-td-country !whitespace-normal leading-snug">
                                                {(() => {
                                                    const names = (countryNames && countryNames !== "—")
                                                        ? countryNames.split(",").map((s: string) => s.trim()).filter(Boolean)
                                                        : [];
                                                    if (names.length === 0) return <span className="text-[#9CA3AF]">—</span>;
                                                    const preview = names.slice(0, 2).join(", ");
                                                    const extra = names.length - 2;
                                                    return (
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewCountriesFor({ cft: record.cft_number, names })}
                                                            className="cft-country-link"
                                                            title={t("codeGeneration.viewAllCountriesAria", { count: names.length, defaultValue: `View all ${names.length} countries` })}
                                                        >
                                                            <span className="cft-country-link-text">{preview}</span>
                                                            {extra > 0 ? (
                                                                <span className="cft-country-link-more">+{extra} {t("codeGeneration.moreCountriesShort", { defaultValue: "more" })}</span>
                                                            ) : null}
                                                        </button>
                                                    );
                                                })()}
                                            </TableCell>
                                            <TableCell className="!whitespace-normal">{modelName}</TableCell>
                                            <TableCell className="cft-td-center">
                                                <div className="cft-action-group">
                                                    <button
                                                        type="button"
                                                        className="cft-action-btn"
                                                        onClick={() => handleLoadCftRecord(record)}
                                                        aria-label={t("codeGeneration.listEditAria")}
                                                    >
                                                        <Edit className="h-4 w-4 stroke-[2.5px]" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="cft-action-btn"
                                                        onClick={() => handleViewDetail(record)}
                                                        aria-label={t("codeGeneration.listViewAria")}
                                                    >
                                                        <Eye className="h-4 w-4 stroke-[2.5px]" />
                                                    </button>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })
                            )}
                        </TableBody>
                    </Table>
                </div>

                <div className="cft-footer">
                    <p className="cft-results-text">
                        {t("codeGeneration.listShowingResults", { shown: paginatedRecords.length, total: totalFiltered })}
                    </p>
                    <div className="cft-pagination">
                        <div className="cft-page-box">{listPage}</div>
                        <span className="cft-page-of">{t("codeGeneration.listPageOf", { totalPages })}</span>
                        <div className="cft-page-nav-group">
                            <button
                                type="button"
                                className="cft-page-nav"
                                disabled={listPage <= 1}
                                onClick={() => setListPage((p) => Math.max(1, p - 1))}
                                aria-label={t("codeGeneration.listPaginationPrev")}
                            >
                                ‹
                            </button>
                            <button
                                type="button"
                                className="cft-page-nav"
                                disabled={listPage >= totalPages}
                                onClick={() => setListPage((p) => Math.min(totalPages, p + 1))}
                                aria-label={t("codeGeneration.listPaginationNext")}
                            >
                                ›
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );

    const renderCreate = () => (
        <div className="w-full animate-in slide-in-from-bottom-4 duration-500">
            <div className="rounded-lg border border-[#E7E7E7] bg-white p-4 shadow-[0px_1px_3px_0px_rgba(0,0,0,0.1),0px_1px_2px_-1px_rgba(0,0,0,0.1)] sm:p-5">
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => navigate("/code-generation")}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#D80C0C] transition-colors"
                        aria-label={t("codeGeneration.listBackToListAria")}
                    >
                        <ChevronLeft className="h-5 w-5" />
                    </button>
                    <p className="text-lg font-semibold text-[#364153]">Create CFT Number</p>
                </div>

                <div className="mt-4 w-full space-y-4 sm:space-y-6">
                    <div
                        className="space-y-4 rounded-lg border border-[#E7E7E7] bg-white p-3 shadow-[0px_1px_3px_0px_rgba(0,0,0,0.1),0px_1px_2px_-1px_rgba(0,0,0,0.1)] sm:space-y-5 sm:p-4"
                        data-figma="1334-40448"
                    >
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-6">
                            <FormField label="CFT Number" required>
                                <Input
                                    placeholder="Enter CFT number"
                                    value={cftNumber}
                                    onChange={(e) => setCftNumber(e.target.value)}
                                    className="h-11 box-border border-2 border-solid border-slate-200 bg-white rounded-lg font-medium text-slate-900 text-sm placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-[#D80C0C]/20 focus-visible:border-[#D80C0C]"
                                />
                            </FormField>
                            <FormField label="WSC market" required>
                                <WscMarketBucketPopover
                                    buckets={displayWscBuckets}
                                    selectedBucketCodes={selectedWscBucketCodes}
                                    onToggleBucket={handleWscBucketToggle}
                                    open={wscBucketPopoverOpen}
                                    onOpenChange={setWscBucketPopoverOpen}
                                    frameClassName="w-full"
                                    triggerButtonClassName={cn(
                                        MAPPING_DROPDOWN_BUTTON_TRIGGER_CLASS,
                                        CG_CREATE_DROPDOWN_TRIGGER_EXTRA
                                    )}
                                    placeholder="Select C10–C14, C00…"
                                    summaryText={wscBucketTriggerSummary}
                                />
                            </FormField>
                            <FormField label="Vehicle Model" required>
                                <DropdownSelect
                                    value={vehicleModelId}
                                    onValueChange={setVehicleModelId}
                                    placeholder="Select Vehicle Model"
                                    triggerClassName={CG_CREATE_DROPDOWN_TRIGGER_EXTRA}
                                    options={vehicleModels.map((m: VehicleModel) => ({
                                        value: m.id,
                                        label: `${m.name} (${m.model_code || "—"})`,
                                    }))}
                                />
                            </FormField>
                            <FormField label={t("codeGeneration.campaignType")} required>
                                <div className="mt-1 flex flex-wrap items-center gap-2 sm:gap-3">
                                    {(["Service", "Recall", "FBR"] as const).map((type) => (
                                        <button
                                            key={type}
                                            type="button"
                                            onClick={() => {
                                                setCampaignType(type);
                                                setWscCodes([]);
                                            }}
                                            className={cn(
                                                "flex h-11 min-w-[120px] items-center justify-center gap-2.5 rounded-xl border-0 px-4 text-sm font-bold transition-all sm:px-6",
                                                campaignType === type
                                                    ? "bg-white text-[#D80C0C]"
                                                    : "bg-white text-slate-400 hover:text-slate-500"
                                            )}
                                        >
                                            <div
                                                className={cn(
                                                    "h-4 w-4 rounded-full border-2 flex items-center justify-center transition-all",
                                                    campaignType === type ? "border-[#D80C0C]" : "border-slate-200"
                                                )}
                                            >
                                                {campaignType === type && <div className="h-2 w-2 rounded-full bg-[#D80C0C]" />}
                                            </div>
                                            {type}
                                        </button>
                                    ))}
                                </div>
                            </FormField>
                        </div>
                        <SegmentRegionReadonlyCards
                            segmentCode={segmentCode}
                            countryCoverage={wscBucketCoverageChips}
                        />
                    </div>

                    <div
                        className="overflow-hidden rounded-2xl border border-[#E7E7E7] bg-white shadow-[0px_1px_3px_0px_rgba(0,0,0,0.1),0px_1px_2px_-1px_rgba(0,0,0,0.1)]"
                        data-figma="1334-40774"
                    >
                        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:p-6">
                            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                                <h3 className="text-[16px] font-medium leading-tight text-[#364153]">{t("codeGeneration.kitPartListTitle")}</h3>
                                <div className="flex items-start gap-1.5 text-xs leading-relaxed text-slate-500 sm:items-center">
                                    <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                    {t("codeGeneration.kitPartListHint")}
                                </div>
                            </div>
                            <Button
                                type="button"
                                className={cn("h-10 w-full gap-2 rounded-lg px-4 sm:w-auto", CG_RED_TINT_BTN)}
                                onClick={openCreateKitPartModal}
                            >
                                <Plus className="h-4 w-4 stroke-[2.5px]" />
                                {t("codeGeneration.kitPartAdd")}
                            </Button>
                        </div>
                        <div className="px-4 pb-4 sm:px-6">
                            <label
                                htmlFor="cg-no-part-details-list"
                                className="!mb-0 !flex w-full min-w-0 !cursor-pointer !items-center gap-3 rounded-md py-0.5 font-normal hover:bg-slate-50"
                            >
                                <div className="relative flex h-5 w-5 shrink-0 items-center justify-center">
                                    <input
                                        id="cg-no-part-details-list"
                                        type="checkbox"
                                        checked={noPartDetailsRequired}
                                        onChange={(e) => setNoPartDetailsRequired(e.target.checked)}
                                        className="peer h-5 w-5 cursor-pointer appearance-none rounded border-2 border-[#E7E7E7] bg-white transition-colors checked:border-[#D80C0C]"
                                    />
                                    <Check
                                        className="pointer-events-none absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[#D80C0C] opacity-0 peer-checked:opacity-100"
                                        strokeWidth={3}
                                        aria-hidden
                                    />
                                </div>
                                <span className="min-w-0 flex-1 text-sm font-normal leading-snug text-gray-700">
                                    {t("codeGeneration.kitPartNoDetailsCheckbox")}
                                </span>
                            </label>
                        </div>
                        {!noPartDetailsRequired && (
                            <div className="px-4 pb-4 sm:px-6 sm:pb-6">
                                {kitParts.length === 0 ? (
                                    <div className="min-h-[120px] rounded-lg border-2 border-solid border-slate-200 bg-slate-50/30 flex items-center justify-center text-sm text-slate-500">
                                        {t("codeGeneration.kitPartEmpty")}
                                    </div>
                                ) : (
                                    <div className="flex flex-wrap gap-4">
                                        {kitParts.map((part: KitPart, pIdx: number) => (
                                            <div
                                                key={part.id}
                                                className="group relative w-full max-w-full rounded-[1.25rem] border border-[#E7E7E7] bg-white p-4 shadow-sm transition-all hover:border-[#D80C0C]/35 sm:max-w-[340px] sm:p-5"
                                            >
                                                <div className="absolute top-4 right-4 flex gap-1">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-slate-400 hover:text-[#D80C0C] hover:bg-red-50 rounded-lg"
                                                        onClick={() => {
                                                            setKitPartPreview(part);
                                                            setKitPartPreviewOpen(true);
                                                        }}
                                                    >
                                                        <Eye className="h-4 w-4" />
                                                    </Button>
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                                                        onClick={() => removeKitPart(pIdx)}
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                                <p className="font-black text-[#D80C0C] text-[15px] pr-20 tracking-tight">{part.kitPartNumber || "—"}</p>
                                                <p className="text-[14px] font-black text-slate-800 mt-2 line-clamp-2 leading-tight">
                                                    {getKitPartDisplayDescription(part as unknown as Record<string, unknown>, materialDescriptions)}
                                                </p>
                                                <p className="text-[11px] font-bold text-slate-400 mt-1 uppercase tracking-wider">{part.descriptionJAP || "—"}</p>
                                                <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3">
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t("codeGeneration.kitPartUnits")}</span>
                                                        <span className="text-[13px] font-black text-slate-700">{part.noOfUnits}</span>
                                                    </div>
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t("codeGeneration.kitPartOrderType")}</span>
                                                        <Badge variant="outline" className="text-[10px] font-black px-2 py-0.5 bg-slate-50 border-slate-200 text-slate-600 rounded-md w-fit">{part.orderType}</Badge>
                                                    </div>
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t("codeGeneration.kitPartSource")}</span>
                                                        <span className="text-[13px] font-black text-slate-700">{part.sourceOfSupply || "—"}</span>
                                                    </div>
                                                    <div className="flex flex-col gap-0.5">
                                                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{t("codeGeneration.kitPartParts")}</span>
                                                        <span className="text-[13px] font-black text-slate-700">{t("codeGeneration.kitPartChildCount", { count: part.childParts?.length ?? 0 })}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div
                        className="rounded-2xl border border-[#FFE0E0] bg-[#FFF5F5] p-4 sm:p-6"
                        data-figma="1334-77946"
                    >
                        <div className="mb-4 flex items-center gap-2">
                            <Sparkles className="h-5 w-5 shrink-0 text-[#D80C0C]" />
                            <h3 className="text-base font-medium text-[#364153]">{t("codeGeneration.autoRefCodesTitle")}</h3>
                        </div>
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
                            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                                <Label className="mb-2 block text-[10px] font-normal uppercase tracking-wider text-[#6A7282]">{t("codeGeneration.labelMftbcAccountingOrder")}</Label>
                                <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-[8px] py-[4px] font-mono text-sm font-semibold text-slate-700">
                                    {accountingOrder || "------"}
                                </span>
                            </div>
                            <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                                <Label className="mb-2 block text-[10px] font-normal uppercase tracking-wider text-[#6A7282]">{t("codeGeneration.labelWscCode")}</Label>
                                <div className="flex min-h-[1.5rem] flex-wrap gap-2">
                                    {wscCodes.length === 0 ? (
                                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-[8px] py-[4px] font-mono text-sm font-semibold text-slate-400">
                                            ------
                                        </span>
                                    ) : (
                                        wscCodes.map((w: WscCode, idx: number) => (
                                            <span
                                                key={idx}
                                                className="inline-flex max-w-[200px] flex-col gap-0.5 rounded-md border border-slate-200 bg-slate-50 px-[8px] py-[4px]"
                                            >
                                                <span className="font-mono text-sm font-semibold leading-tight text-slate-700">{w.wsc_code}</span>
                                                <span className="break-words text-[10px] font-normal leading-snug text-slate-500">
                                                    {w.subtext || w.region_name || "—"}
                                                </span>
                                            </span>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-8 flex flex-col gap-4 border-t border-[#E7E7E7] pt-6 sm:flex-row sm:items-center sm:justify-between">
                    <Button
                        type="button"
                        variant="outline"
                        className="h-10 w-full gap-2 rounded-lg border-slate-200 px-6 font-medium text-slate-700 hover:bg-slate-50 sm:w-auto"
                        onClick={() => navigate("/code-generation")}
                    >
                        <ChevronLeft className="h-4 w-4" />
                        {t("codeGeneration.formBack")}
                    </Button>
                    <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                        <Button
                            type="button"
                            variant="outline"
                            className="h-10 w-full gap-2 rounded-lg border-slate-200 bg-white px-6 font-semibold text-slate-700 shadow-sm hover:bg-slate-50 sm:w-auto"
                        >
                            <RefreshCw className="h-4 w-4" />
                            {t("codeGeneration.formSyncD2s")}
                        </Button>
                        <Button
                            type="button"
                            className={cn("h-10 w-full gap-2 rounded-lg px-6 sm:w-auto", CG_RED_TINT_BTN)}
                            onClick={handleGenerateCodes}
                            disabled={generating || !cftNumber}
                        >
                            {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                            {t("codeGeneration.formGenerateCodes")}
                        </Button>
                        <Button
                            type="button"
                            className={cn("h-10 w-full gap-2 rounded-lg px-6 sm:w-auto", CG_GREEN_OUTLINE_BTN)}
                            onClick={handleSave}
                            disabled={!cftNumber}
                            title={!(wscCodes.length && accountingOrder) ? t("codeGeneration.formSaveDraftTitle") : undefined}
                        >
                            <CheckCircle2 className="h-4 w-4" />
                            {cftNumber && (!wscCodes.length || !accountingOrder) ? t("codeGeneration.formSaveDraft") : t("codeGeneration.formSaveCodes")}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );

    const renderDetailModal = () => {
        const parts = selectedDetailRecord?.parts_json
            ? typeof selectedDetailRecord.parts_json === "string"
                ? JSON.parse(selectedDetailRecord.parts_json)
                : selectedDetailRecord.parts_json
            : [];
        const wscCodesArr = selectedDetailRecord ? parseWscCodesForList(selectedDetailRecord) : [];

        return (
            <Dialog open={detailModalOpen} onOpenChange={setDetailModalOpen}>
                <DialogContent
                    className="sm:max-w-[1000px] w-full p-0 overflow-hidden rounded-[1.5rem] border-0 shadow-2xl bg-white"
                >
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
                        <DialogTitle className="text-xl font-bold tracking-tight text-slate-900">
                            CFT Number Detail
                        </DialogTitle>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDetailModalOpen(false)}
                            className="h-8 w-8 rounded-full hover:bg-slate-100 text-slate-400"
                        >
                            <X className="h-5 w-5" />
                        </Button>
                    </div>

                    <div className="px-8 pb-8 pt-6 max-h-[85vh] overflow-y-auto">
                        {/* Title and Sync Badge */}
                        <div className="flex justify-between items-center mb-8">
                            <h2 className="text-3xl font-black text-slate-800">
                                #{selectedDetailRecord?.cft_number}
                            </h2>
                            <Badge className="bg-emerald-100/80 text-emerald-600 border border-emerald-200/60 px-3 py-1 font-semibold rounded-lg hover:bg-emerald-100">
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Synced to D2S
                            </Badge>
                        </div>

                        {/* Top Info Grid */}
                        <div className="flex justify-between items-center mb-4 pb-2">
                            <span className="text-sm font-medium text-slate-500">MFTBC Accounting Order Number</span>
                            <span className="text-sm font-semibold text-slate-800">{selectedDetailRecord?.mftbc_accounting_order || "—"}</span>
                        </div>
                        <div className="flex justify-between items-center mb-4 pb-2">
                            <span className="text-sm font-medium text-slate-500">Segment Code</span>
                            <span className="text-sm font-semibold text-slate-800">{selectedDetailRecord?.segment_code || "—"}</span>
                        </div>
                        <div className="flex justify-between items-center mb-8">
                            <span className="text-sm font-medium text-slate-500">Vehicle Model</span>
                            <span className="text-sm font-semibold text-slate-800">
                                {vehicleModels.find((m: VehicleModel) => m.id === selectedDetailRecord?.vehicle_model_id)?.name ||
                                    selectedDetailRecord?.vehicle_model_id ||
                                    "—"}
                            </span>
                        </div>

                        {/* WSC Code Section */}
                        <div className="border border-slate-200 rounded-xl p-5 mb-8">
                            <h3 className="text-sm font-semibold text-slate-600 mb-4">WSC Code</h3>
                            <div className="flex flex-wrap gap-3">
                                {wscCodesArr.map((w: any, idx: number) => (
                                    <div key={idx} className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-3 min-w-[140px] max-w-xs">
                                        <div className="text-[13px] font-bold text-slate-800 tracking-tight">{w.wsc_code || "—"}</div>
                                        <div className="text-[11px] text-slate-500 leading-snug mt-1 break-words">{w.subtext || w.region_name || "—"}</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Kit Parts List Title */}
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-base font-bold text-slate-800">Kit Parts List</h3>
                            <Badge className="bg-amber-100/70 text-amber-900 border border-amber-200/60 px-3 flex items-center gap-1.5 rounded-lg font-semibold hover:bg-amber-100 shadow-sm">
                                <Layers className="h-3.5 w-3.5 text-amber-600" />
                                {parts.length} Kit Parts
                            </Badge>
                        </div>

                        {/* Kit Parts Table */}
                        <div className="border border-slate-200 rounded-2xl overflow-hidden">
                            <Table variant="data">
                                <TableHeader>
                                    <TableRow className="h-12 border-0 hover:bg-transparent">
                                        <TableHead className="w-10">
                                            {/* Spacer for chevron block */}
                                        </TableHead>
                                        <TableHead className="text-xs font-medium text-[#6A7282]">Kit Part Number</TableHead>
                                        <TableHead className="text-xs font-medium text-[#6A7282]">Description</TableHead>
                                        <TableHead className="text-center text-xs font-medium text-[#6A7282]">Units</TableHead>
                                        <TableHead className="text-center text-xs font-medium text-[#6A7282]">Order Type</TableHead>
                                        <TableHead className="text-center text-xs font-medium text-[#6A7282]">Source</TableHead>
                                        <TableHead className="pr-4 text-center text-xs font-medium text-[#6A7282]">No. of Parts</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {parts.map((p: any, idx: number) => {
                                        const isExpanded = !!expandedDetailParts[idx];
                                        return (
                                            <React.Fragment key={idx}>
                                                <TableRow 
                                                    className={cn(
                                                        "h-14 cursor-pointer transition-colors border-b",
                                                        isExpanded ? "bg-[#FFF8F8] hover:bg-[#FFF8F8] border-red-100" : "border-[#E7E7E7] hover:bg-[#F5F6F8]",
                                                    )}
                                                    onClick={() => setExpandedDetailParts(prev => ({ ...prev, [idx]: !prev[idx] }))}
                                                >
                                                    <TableCell className="w-10 text-center pl-4 text-slate-400">
                                                        {isExpanded ? <ChevronDown className="w-4 h-4 ml-2" /> : <ChevronRight className="w-4 h-4 ml-2 text-slate-400" />}
                                                    </TableCell>
                                                    <TableCell className="font-semibold text-slate-700 text-[13px] whitespace-nowrap">
                                                        {p.kitPartNumber || "—"}
                                                    </TableCell>
                                                    <TableCell
                                                        className="text-slate-600 text-[13px] truncate max-w-[200px]"
                                                        title={getKitPartDisplayDescription(
                                                            p as Record<string, unknown>,
                                                            materialDescriptions
                                                        )}
                                                    >
                                                        {getKitPartDisplayDescription(
                                                            p as Record<string, unknown>,
                                                            materialDescriptions
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-slate-700 font-medium text-[13px] text-center">
                                                        {p.noOfUnits != null && p.noOfUnits !== "" ? p.noOfUnits : "—"}
                                                    </TableCell>
                                                    <TableCell className="text-center">
                                                        <Badge className="bg-slate-200/70 text-slate-700 font-medium border-0 px-2.5 shadow-none rounded-md hover:bg-slate-200">
                                                            {p.orderType || "—"}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell className="text-slate-600 text-[13px] text-center">
                                                        {p.sourceOfSupply || "—"}
                                                    </TableCell>
                                                    <TableCell className="text-slate-700 font-medium text-[13px] text-center pr-4">
                                                        {p.childParts?.length ?? 0}
                                                    </TableCell>
                                                </TableRow>

                                                {/* Expanded Child Parts Table */}
                                                {isExpanded && p.childParts && p.childParts.length > 0 && (
                                                    <TableRow className="bg-[#FFF8F8] hover:bg-[#FFF8F8] border-b border-red-100">
                                                        <TableCell colSpan={7} className="p-0 pb-6 pt-2 px-14">
                                                            <div className="bg-white border border-slate-200/70 rounded-xl overflow-hidden shadow-sm">
                                                                <Table variant="data">
                                                                    <TableHeader>
                                                                        <TableRow className="h-10 border-0 hover:bg-transparent">
                                                                            <TableHead className="border-none pl-6 text-xs font-medium text-[#6A7282]">Part Number</TableHead>
                                                                            <TableHead className="border-none text-xs font-medium text-[#6A7282]">Description</TableHead>
                                                                            <TableHead className="border-none pr-6 text-center text-xs font-medium text-[#6A7282]">Units</TableHead>
                                                                        </TableRow>
                                                                    </TableHeader>
                                                                    <TableBody>
                                                                        {p.childParts.map((cp: any, cidx: number) => (
                                                                            <TableRow key={cidx} className="border-b last:border-0 border-slate-50 hover:bg-transparent h-12">
                                                                                <TableCell className="text-[13px] font-medium text-slate-700 pl-6 border-none">
                                                                                    {cp.partNumber || "—"}
                                                                                </TableCell>
                                                                                <TableCell className="text-[13px] text-slate-600 border-none">
                                                                                    {String(cp.description ?? "").trim() &&
                                                                                    !["undefined", "null", "nan"].includes(
                                                                                        String(cp.description).trim().toLowerCase()
                                                                                    )
                                                                                        ? cp.description
                                                                                        : "—"}
                                                                                </TableCell>
                                                                                <TableCell className="text-[13px] font-medium text-slate-700 text-center pr-6 border-none">
                                                                                    {cp.quantity != null && cp.quantity !== "" ? cp.quantity : "—"}
                                                                                </TableCell>
                                                                            </TableRow>
                                                                        ))}
                                                                    </TableBody>
                                                                </Table>
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
        );
    };

    return (
        <div className="animate-in fade-in duration-700 min-h-screen pb-32">
            <div className="px-4">
                {renderList()}
            </div>

            <KitPartPreviewDialog
                open={kitPartPreviewOpen}
                onOpenChange={(open) => {
                    setKitPartPreviewOpen(open);
                    if (!open) setKitPartPreview(null);
                }}
                part={kitPartPreview}
                materialDescriptions={materialDescriptions}
            />

            {renderDetailModal()}
            <D2SPreviewModal
                open={d2sModalOpen}
                onOpenChange={setD2sModalOpen}
                cftNumber={selectedCftForD2s}
                onSyncComplete={handleD2sSyncComplete}
            />

            {viewCountriesFor ? (
                <Sheet
                    open={viewCountriesFor != null}
                    onOpenChange={(open) => {
                        if (!open) setViewCountriesFor(null);
                    }}
                >
                    <SheetContent side="right" className="w-[92vw] border-l border-[#E5E7EB] p-0 sm:max-w-[480px]">
                        <SheetHeader className="border-b border-[#EAECF0] px-5 py-4 pr-12">
                            <SheetTitle className="text-[16px] font-semibold text-[#111827]">
                                {t("codeGeneration.viewAllCountriesTitle", { defaultValue: "Country Coverage" })}
                            </SheetTitle>
                            <SheetDescription className="mt-1 inline-flex w-fit rounded-md bg-[#F2F4F7] px-2 py-1 text-[11px] font-medium text-[#475467]">
                                {viewCountriesFor.cft}
                            </SheetDescription>
                        </SheetHeader>
                        <div className="flex h-[calc(100vh-88px)] flex-col">
                            <div className="flex items-center justify-between border-b border-[#F1F1F1] bg-[#FAFAFA] px-5 py-3">
                                <span className="text-[12px] font-medium uppercase tracking-wide text-[#667085]">
                                    {t("codeGeneration.viewAllCountriesCount", {
                                        count: viewCountriesFor.names.length,
                                        defaultValue: "{{count}} countries",
                                    })}
                                </span>
                            </div>
                            <div className="flex-1 overflow-y-auto px-5 py-4">
                                <ul className="flex flex-col gap-1.5">
                                    {viewCountriesFor.names.map((name, idx) => (
                                        <li
                                            key={`${name}-${idx}`}
                                            className="flex items-center gap-3 rounded-md border border-[#EAECF0] bg-white px-3 py-2 text-[13px] text-[#344054]"
                                        >
                                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#F2F4F7] text-[10px] font-semibold text-[#475467]">
                                                {idx + 1}
                                            </span>
                                            <span className="truncate">{name}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>
                    </SheetContent>
                </Sheet>
            ) : null}

            {/* Create Kit Part Modal - Figma */}
            <Dialog open={createKitPartModalOpen} onOpenChange={setCreateKitPartModalOpen}>
                <DialogContent className="flex max-h-[calc(100vh-2rem)] max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 p-0 shadow-xl">
                    <DialogHeader className="flex shrink-0 flex-row items-center justify-between border-b border-slate-100 p-6">
                        <DialogTitle className="text-lg font-bold text-slate-900">{t("codeGeneration.kitModalTitle")}</DialogTitle>
                        <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" onClick={() => setCreateKitPartModalOpen(false)}>
                            <X className="h-5 w-5" />
                        </Button>
                    </DialogHeader>
                    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormField label={t("codeGeneration.kitModalDescEn")} required>
                                <DropdownSelect
                                    options={materialDescriptionOptions}
                                    value={newKitPartMaterialId}
                                    onValueChange={(v: string) => {
                                        setNewKitPartMaterialId(v);
                                        const d = materialDescriptions.find((x) => x.id === v);
                                        if (d) {
                                            setNewKitPartDescEn(d.description_en);
                                            setNewKitPartDescJp(d.description_ja);
                                        }
                                    }}
                                    placeholder={t("codeGeneration.selectOption")}
                                    searchable
                                    pagination
                                />
                            </FormField>
                            <FormField label={t("codeGeneration.kitModalDescJp")} required>
                                <Input value={newKitPartDescJp} readOnly className="h-10 rounded-lg bg-slate-50 border-slate-200" placeholder={t("codeGeneration.selectOption")} />
                            </FormField>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <FormField label={t("codeGeneration.kitModalFfUnits")} required>
                                <Input type="number" min={1} value={newKitPartUnits} onChange={(e) => setNewKitPartUnits(Number(e.target.value) || 1)} className="h-10 rounded-lg" />
                            </FormField>
                            <FormField label={t("codeGeneration.kitModalOrderType")} required>
                                <Select value={newKitPartOrderType} onValueChange={(v: "FOC" | "Billable") => setNewKitPartOrderType(v)}>
                                    <SelectTrigger className="h-10 rounded-lg border-slate-200">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="FOC">FOC</SelectItem>
                                        <SelectItem value="Billable">Billable</SelectItem>
                                    </SelectContent>
                                </Select>
                            </FormField>
                        </div>
                        <FormField label={t("codeGeneration.kitModalSource")} required>
                            <Select value={newKitPartSource} onValueChange={setNewKitPartSource}>
                                <SelectTrigger className="h-10 rounded-lg border-slate-200">
                                    <SelectValue placeholder={t("codeGeneration.selectOption")} />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Local">Local</SelectItem>
                                    <SelectItem value="Direct">Direct</SelectItem>
                                    <SelectItem value="Source of FF">Source of FF</SelectItem>
                                </SelectContent>
                            </Select>
                        </FormField>
                        <div className="border-t border-slate-100 pt-4">
                            <div className="flex items-center justify-between mb-3">
                                <Label className="text-sm font-medium text-slate-800">{t("codeGeneration.kitModalParts")}</Label>
                                <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg gap-1" onClick={() => setNewKitPartChildParts((prev) => [...prev, { id: String(Date.now()), partNumber: "", description: "", quantity: 1 }])}>
                                    <Plus className="h-3.5 w-3.5" />
                                    {t("codeGeneration.kitModalAddParts")}
                                </Button>
                            </div>
                            <div className="space-y-2">
                                {newKitPartChildParts.map((cp, idx) => (
                                    <div key={cp.id} className="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-slate-50 border border-slate-100">
                                        <Input placeholder={t("codeGeneration.kitModalPartNumberPh")} value={cp.partNumber} onChange={(e) => setNewKitPartChildParts((prev) => prev.map((c, i) => i === idx ? { ...c, partNumber: e.target.value } : c))} className="h-9 flex-1 min-w-[100px]" />
                                        <Input type="number" placeholder={t("codeGeneration.kitModalQuantityPh")} value={cp.quantity} onChange={(e) => setNewKitPartChildParts((prev) => prev.map((c, i) => i === idx ? { ...c, quantity: Number(e.target.value) || 1 } : c))} className="h-9 w-20" />
                                        <Input placeholder={t("codeGeneration.kitModalDescriptionPh")} value={cp.description} onChange={(e) => setNewKitPartChildParts((prev) => prev.map((c, i) => i === idx ? { ...c, description: e.target.value } : c))} className="h-9 flex-1 min-w-[120px]" />
                                        <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-slate-400 hover:text-red-600 shrink-0" onClick={() => setNewKitPartChildParts((prev) => prev.filter((_, i) => i !== idx))}>
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-[#FFF5F5] border border-[#FFE8E8]">
                            <div className="flex-1 min-w-[200px]">
                                <Label className="text-xs font-medium text-slate-600 block mb-1">{t("codeGeneration.kitModalKitPartNumber")}</Label>
                                <span className="font-mono font-bold text-slate-700">{newKitPartGeneratedNumber || t("codeGeneration.emDash")}</span>
                            </div>
                            <Button type="button" className="font-semibold h-9 px-4 rounded-lg gap-2" onClick={handleGenerateNewKitPartNumber}>
                                <Sparkles className="h-4 w-4" />
                                {t("codeGeneration.kitModalGenerate")}
                            </Button>
                        </div>
                    </div>
                    <div className="flex shrink-0 justify-end border-t border-slate-100 p-6">
                        <Button
                            className="font-semibold px-6 rounded-lg"
                            onClick={handleDoneCreateKitPart}
                            disabled={!newKitPartModalValid}
                        >
                            {t("codeGeneration.kitModalDone")}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
