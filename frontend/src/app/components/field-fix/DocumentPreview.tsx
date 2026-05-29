import { FileText, Download, CheckCircle, Printer, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { useState, useEffect, useMemo } from "react";

import { StandardVinTable } from "./StandardVinTable";
import { normalizeToStandardVinRow } from "./standardVinRow";
import { api } from "../../../lib/api";

interface DocumentPreviewProps {
    type: "cover_letter" | "work_order" | "vin_list" | "uploaded_file";
    data: any;
    file?: File | null;
    fieldFixId?: string;
    /** When set, regional document download URLs include this query (CS regional generate). */
    regionId?: string | null;
    procedures: any[];
    vinRows?: any[];
    onApprove?: (generatedFile?: File) => void;
    onClose?: () => void;
    isSequentialFlow?: boolean;
    /** When the file lives in blob storage (after save), fetch preview with auth. */
    serverDocumentType?: "qm_document" | "region_document";
    serverFileName?: string;
}

function formatDateDDMMYYYY(d: Date) {
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
}

function formatMonthYear(val: unknown): string {
    if (val == null || val === "") return "[Month, year]";
    const d = val instanceof Date ? val : new Date(String(val));
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

const clCell = "border border-black border-solid p-2 align-top text-[11px] leading-snug";
const clCellCenter = `${clCell} text-center align-middle`;
const clTh = `${clCell} font-bold bg-white`;

function VerticalLabel({ children }: { children: string }) {
    return (
        <div className="flex h-full min-h-[100px] w-full items-center justify-center py-2">
            <span
                className="block whitespace-nowrap text-center text-[10px] font-bold leading-none tracking-tight text-black"
                style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
            >
                {children}
            </span>
        </div>
    );
}

function AttachmentBox({ children }: { children: string }) {
    return (
        <span className="inline-block border border-black border-solid bg-white px-2 py-1 text-center text-[10px] font-normal text-black">
            {children}
        </span>
    );
}

export function DocumentPreview({ type, data, file, fieldFixId, regionId = null, procedures, vinRows = [], onApprove, onClose, isSequentialFlow = false, serverDocumentType, serverFileName }: DocumentPreviewProps) {
    const today = formatDateDDMMYYYY(new Date());
    const [vinPage, setVinPage] = useState(1);
    const [isGenerating, setIsGenerating] = useState(false);
    const vinsPerPage = 25;

    const localObjectUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
    useEffect(() => {
        return () => {
            if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
        };
    }, [localObjectUrl]);

    const [serverPreview, setServerPreview] = useState<{ url: string; mime: string } | null>(null);

    useEffect(() => {
        if (file) {
            setServerPreview((prev) => {
                if (prev?.url) URL.revokeObjectURL(prev.url);
                return null;
            });
            return () => {};
        }
        if (!fieldFixId || !serverDocumentType) {
            setServerPreview((prev) => {
                if (prev?.url) URL.revokeObjectURL(prev.url);
                return null;
            });
            return () => {};
        }

        const ac = new AbortController();
        const baseUrl =
            (typeof window !== "undefined" && (window as unknown as { _env_?: { VITE_API_URL?: string } })._env_?.VITE_API_URL) ||
            import.meta.env.VITE_API_URL ||
            "";

        (async () => {
            try {
                const token = typeof localStorage !== "undefined" ? localStorage.getItem("token") : null;
                const r = await fetch(
                    `${baseUrl}/api/field-fixes/${fieldFixId}/documents/${serverDocumentType}/download`,
                    { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: ac.signal }
                );
                if (!r.ok) return;
                const mime = r.headers.get("content-type") || "application/octet-stream";
                const blob = await r.blob();
                const url = URL.createObjectURL(blob);
                if (ac.signal.aborted) {
                    URL.revokeObjectURL(url);
                    return;
                }
                setServerPreview((prev) => {
                    if (prev?.url) URL.revokeObjectURL(prev.url);
                    return { url, mime };
                });
            } catch {
                if (!ac.signal.aborted) {
                    setServerPreview((prev) => {
                        if (prev?.url) URL.revokeObjectURL(prev.url);
                        return null;
                    });
                }
            }
        })();

        return () => {
            ac.abort();
            setServerPreview((prev) => {
                if (prev?.url) URL.revokeObjectURL(prev.url);
                return null;
            });
        };
    }, [file, fieldFixId, serverDocumentType]);

    const handleDownload = () => {
        if (file) {
            const url = URL.createObjectURL(file);
            const a = document.createElement("a");
            a.href = url;
            a.download = file.name;
            a.click();
            URL.revokeObjectURL(url);
            return;
        }
        if (fieldFixId && serverDocumentType) {
            const baseUrl =
                (typeof window !== "undefined" && (window as unknown as { _env_?: { VITE_API_URL?: string } })._env_?.VITE_API_URL) ||
                import.meta.env.VITE_API_URL ||
                "";
            const token = typeof localStorage !== "undefined" ? localStorage.getItem("token") : null;
            void (async () => {
                const r = await fetch(
                    `${baseUrl}/api/field-fixes/${fieldFixId}/documents/${serverDocumentType}/download`,
                    { headers: token ? { Authorization: `Bearer ${token}` } : {} }
                );
                if (!r.ok) return;
                const blob = await r.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = serverFileName || "document";
                a.click();
                URL.revokeObjectURL(url);
            })();
            return;
        }
        if (!fieldFixId) {
            if (type === "work_order") {
                const baseUrl =
                    (typeof window !== "undefined" && (window as unknown as { _env_?: { VITE_API_URL?: string } })._env_?.VITE_API_URL) ||
                    import.meta.env.VITE_API_URL ||
                    "";
                const path = "/api/documents/templates/QM_WORK_ORDER";
                window.open(baseUrl ? `${baseUrl.replace(/\/$/, "")}${path}` : path, "_blank");
            }
            return;
        }
        if (type !== "cover_letter" && type !== "work_order" && type !== "vin_list") {
            return;
        }
        void (async () => {
            try {
                await api.fieldFixes.downloadDocumentToFile(fieldFixId, type, {
                    regionId: regionId ?? undefined,
                });
            } catch (err) {
                console.error("Document download failed", err);
            }
        })();
    };

    const handleConfirm = async () => {
        if (!onApprove) return;

        if (type !== 'cover_letter' && type !== 'work_order') {
            return onApprove();
        }

        const element = document.getElementById("document-preview-content");
        if (!element) return onApprove();

        setIsGenerating(true);
        try {
            // As per user request: Skip PDF generation to avoid hanging/crashing.
            // Just simulate a slight delay for UX and confirm
            await new Promise(resolve => setTimeout(resolve, 800));
            
            // To satisfy onApprove expecting a File if needed, we can pass nothing or a dummy file. 
            // The system works fine without it since "no need to save the pdf for now."
            onApprove();
        } catch (error) {
            console.error("Confirmation failed:", error);
            onApprove(); // Fallback
        } finally {
            setIsGenerating(false);
        }
    };

    const renderCoverLetter = () => {
        const cftNo = data.cftNumber != null && data.cftNumber !== "" ? String(data.cftNumber) : "";
        const cftTeam = data.cftType != null && data.cftType !== "" ? String(data.cftType) : "";
        const title = data.name != null && data.name !== "" ? String(data.name) : "";
        const model = data.vehicleModelName != null && data.vehicleModelName !== "" ? String(data.vehicleModelName) : "";
        const vinCount = Number(data.totalVINs) || 0;
        const failureDesc =
            (data.workDescription != null && String(data.workDescription).trim() !== ""
                ? String(data.workDescription)
                : data.workSummary != null && String(data.workSummary).trim() !== ""
                  ? String(data.workSummary)
                  : "") || "—";
        const workDesc =
            data.workSummary != null && String(data.workSummary).trim() !== "" ? String(data.workSummary) : failureDesc;
        const effFrom = formatMonthYear(data.qmReleaseDate);
        const effTo = formatMonthYear(data.targetEndDate);
        const effectiveLine = `From the start/end of ${effFrom} to the end of ${effTo}`;

        return (
            <div
                id="document-preview-content"
                className="mx-auto min-h-[1000px] w-full max-w-full border border-neutral-300 bg-white p-6 font-sans text-[11px] leading-normal text-black shadow-inner sm:p-8"
                style={{ fontFamily: "Calibri, Arial, Helvetica, sans-serif" }}
            >
                <h1 className="mb-2 text-center text-[12px] font-bold underline decoration-black underline-offset-2">
                    To: Senior Manager, Customer Services - FUSO Technical Field Service and Warranty
                </h1>
                <p className="mb-4 text-center text-[11px]">
                    Please make necessary arrangements for the modification work as follows.
                </p>

                <table className="w-full border-collapse border border-black border-solid table-fixed">
                    <colgroup>
                        <col className="w-[10%]" />
                        <col className="w-[22%]" />
                        <col className="w-[22%]" />
                        <col className="w-[22%]" />
                        <col className="w-[24%]" />
                    </colgroup>
                    <tbody>
                        <tr>
                            <td colSpan={2} className={clCell}>
                                <span className="font-bold">CFT No.</span>
                                <div className="mt-1 min-h-[1.25rem] whitespace-pre-wrap">{cftNo || "\u00a0"}</div>
                            </td>
                            <td colSpan={3} className={clCell}>
                                <span className="font-bold">CFT Team</span>
                                <div className="mt-1 min-h-[1.25rem] whitespace-pre-wrap">{cftTeam || "\u00a0"}</div>
                            </td>
                        </tr>
                        <tr>
                            <td colSpan={5} className={clCell}>
                                <span className="font-bold">Title</span>
                                <div className="mt-1 min-h-[1.25rem] whitespace-pre-wrap font-normal">{title || "\u00a0"}</div>
                            </td>
                        </tr>
                        <tr>
                            <td className={clCell}>
                                <span className="font-bold">Model</span>
                                <div className="mt-1 min-h-[1.25rem] whitespace-pre-wrap">{model || "\u00a0"}</div>
                            </td>
                            <td className={clCell}>
                                <span className="font-bold">Number of Affected Vehicles</span>
                            </td>
                            <td className={clCell} colSpan={3}>
                                <span className="underline decoration-wavy decoration-red-600">
                                    Total: {vinCount} units
                                </span>{" "}
                                <span className="underline decoration-blue-600">(x countries)</span>{" "}
                                <AttachmentBox>[See attachment 1]</AttachmentBox>
                            </td>
                        </tr>
                        <tr>
                            <td colSpan={5} className={clCell}>
                                <span className="font-bold">Description of failure</span>
                                <div className="mt-2 min-h-[2.5rem] whitespace-pre-wrap text-[11px] font-normal leading-snug">
                                    {failureDesc}
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td className={clCell}>
                                <span className="font-bold">Effective timing</span>
                            </td>
                            <td className={clCell} colSpan={2}>
                                {effectiveLine}
                            </td>
                            <td className={clCell} colSpan={2}>
                                <span className="font-bold">Description of work</span>
                                <div className="mt-2 min-h-[2.5rem] whitespace-pre-wrap text-[11px] font-normal leading-snug">
                                    {workDesc}
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td className={`${clCell} w-10 max-w-[2.25rem] p-1`} rowSpan={2}>
                                <VerticalLabel>Warranty claim</VerticalLabel>
                            </td>
                            <td className={clTh}>Work Description</td>
                            <td className={clTh}>MFTBC Internal Order</td>
                            <td className={clTh}>Allowable Labor Time [Hour/unit]</td>
                            <td className={clTh}>Distributor warranty order No.</td>
                        </tr>
                        <tr>
                            <td colSpan={4} className={`${clCellCenter} min-h-[4.5rem] py-6`}>
                                <AttachmentBox>[See attachment 2]</AttachmentBox>
                            </td>
                        </tr>
                        <tr>
                            <td colSpan={2} className={`${clCell} font-bold`}>
                                Work procedure
                            </td>
                            <td colSpan={3} className={`${clCellCenter} min-h-[3rem]`}>
                                <AttachmentBox>[See attachment 3]</AttachmentBox>
                            </td>
                        </tr>
                        <tr>
                            <td className={`${clCell} w-10 max-w-[2.25rem] p-1 align-middle`} rowSpan={2}>
                                <VerticalLabel>Necessary Parts</VerticalLabel>
                            </td>
                            <td colSpan={4} className="border border-black border-solid p-0 align-stretch">
                                <table className="w-full border-collapse text-[10px]">
                                    <thead>
                                        <tr>
                                            <td className={clTh}>No</td>
                                            <td className={clTh}>Parts no.</td>
                                            <td className={clTh}>Parts name</td>
                                            <td className={clTh}>Quantity/vehicle</td>
                                            <td className={clTh}>Number of units</td>
                                            <td className={clTh}>Quantity</td>
                                            <td className={clTh}>Delivery time</td>
                                            <td className={clTh}>note</td>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr>
                                            <td className={clCellCenter}>1</td>
                                            <td className={clCell} colSpan={6}>
                                                <div className="relative min-h-[3rem] py-3">
                                                    <div className="pointer-events-none absolute inset-1 flex items-center justify-center border border-dashed border-neutral-500 bg-neutral-100/90">
                                                        <span className="text-[10px] font-normal">See attachment 3</span>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className={clCell} />
                                        </tr>
                                        <tr>
                                            <td className={clCellCenter}>2</td>
                                            <td className={clCell} colSpan={7} />
                                        </tr>
                                        <tr>
                                            <td className={clCellCenter}>3</td>
                                            <td className={clCell} colSpan={7} />
                                        </tr>
                                    </tbody>
                                </table>
                            </td>
                        </tr>
                        <tr>
                            <td className={`${clCell} font-bold`}>Supply method</td>
                            <td className={clCell} colSpan={3}>
                                {"\u00a0"}
                            </td>
                        </tr>
                        <tr>
                            <td className={`${clCell} w-10 max-w-[2.25rem] p-1 align-middle`}>
                                <VerticalLabel>Treatment of old parts</VerticalLabel>
                            </td>
                            <td className={clCell} colSpan={2}>
                                <ol className="list-decimal pl-4 text-[11px] leading-relaxed">
                                    <li>
                                        Disposal (<span className="inline-block min-w-[2rem] border-b border-black" />)
                                    </li>
                                    <li>
                                        Return (<span className="inline-block min-w-[2rem] border-b border-black" />)
                                    </li>
                                    <li>Other (No replacement parts)</li>
                                </ol>
                            </td>
                            <td colSpan={2} className="border border-black border-solid p-0 align-stretch">
                                <table className="h-full min-h-[120px] w-full border-collapse">
                                    <tbody>
                                        <tr>
                                            <td className={`${clCellCenter} w-1/2`}>
                                                <VerticalLabel>QMM L3</VerticalLabel>
                                            </td>
                                            <td className={`${clCellCenter} w-1/2`}>
                                                <VerticalLabel>QMM L4</VerticalLabel>
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className={clCellCenter}>
                                                <VerticalLabel>PST L4</VerticalLabel>
                                            </td>
                                            <td className={clCellCenter}>
                                                <VerticalLabel>FA staff</VerticalLabel>
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </td>
                        </tr>
                    </tbody>
                </table>

                <div className="mt-4 flex flex-wrap justify-end gap-8 text-[11px]">
                    <label className="inline-flex cursor-default items-center gap-2">
                        <span className="inline-block h-3.5 w-3.5 shrink-0 border border-black border-solid bg-white" />
                        CS TA/SCF checked
                    </label>
                    <label className="inline-flex cursor-default items-center gap-2">
                        <span className="inline-block h-3.5 w-3.5 shrink-0 border border-black border-solid bg-white" />
                        D2S 5 items checked
                    </label>
                </div>
            </div>
        );
    };

    const renderWorkOrder = () => {
        const woCell = "border border-black border-solid p-2 align-top text-[11px] leading-snug";
        const woHeader = `${woCell} bg-[#173A6A] text-white font-bold text-center align-middle`;
        const woTitleCell = `${woCell} font-bold underline`;
        const woBlue = `${woCell} bg-[#D9E1F2] font-bold`;

        const titleVal = data.name != null && String(data.name).trim() !== "" ? String(data.name) : "";
        const classification = data.campaignType != null && String(data.campaignType).trim() !== "" ? String(data.campaignType) : "Service Campaign";
        const model = data.vehicleModelName != null && String(data.vehicleModelName).trim() !== "" ? String(data.vehicleModelName) : "";
        const failureDesc =
            data.workDescription != null && String(data.workDescription).trim() !== ""
                ? String(data.workDescription)
                : data.workSummary != null && String(data.workSummary).trim() !== ""
                  ? String(data.workSummary)
                  : "";
        const mftbcOrder = data.mftbcAccountingOrder != null && String(data.mftbcAccountingOrder).trim() !== ""
            ? String(data.mftbcAccountingOrder)
            : "";

        // Build per-WSC region blocks. Falls back to a single block based on the field fix's
        // primary WSC when wscCodes is missing/empty so the preview keeps rendering for legacy data.
        type WscEntry = {
            wsc_code?: string;
            region_id?: string | null;
            region_code?: string | null;
            region_name?: string | null;
            subtext?: string | null;
        };
        const wscList: WscEntry[] = Array.isArray((data as { wscCodes?: WscEntry[] }).wscCodes)
            ? ((data as { wscCodes?: WscEntry[] }).wscCodes as WscEntry[])
            : [];
        const blocks: WscEntry[] = wscList.length > 0
            ? wscList
            : [{
                  wsc_code: data.wscCode != null ? String(data.wscCode) : "",
                  region_code: data.regionCode != null ? String(data.regionCode) : "",
                  region_name: data.regionName != null ? String(data.regionName) : "",
                  subtext: data.regionName != null ? String(data.regionName) : "",
              }];

        // Per-region VIN counts derived from the same effective region the backend uses
        // (vin_region_id ?? country.region_id), with a fallback to the global total if no
        // VIN rows are loaded into the preview yet.
        const vinCountByRegion = new Map<string, number>();
        for (const v of Array.isArray(vinRows) ? vinRows : []) {
            const rid =
                (v as Record<string, unknown>).effective_region_id ??
                (v as Record<string, unknown>).vin_region_id ??
                (v as Record<string, unknown>).country_region_id ??
                (v as Record<string, unknown>).region_id ??
                null;
            if (!rid) continue;
            const key = String(rid);
            vinCountByRegion.set(key, (vinCountByRegion.get(key) || 0) + 1);
        }
        const globalVinTotal = Number(data.totalVINs) || (Array.isArray(vinRows) ? vinRows.length : 0);

        const deriveDomExp = (regionCode: string | null | undefined): string => {
            const c = String(regionCode || "").trim().toUpperCase();
            if (!c) return "";
            return c === "DOM" ? "DOM" : "EXP";
        };

        return (
            <div
                id="document-preview-content"
                className="mx-auto w-full max-w-[1100px] border border-neutral-300 bg-white p-6 font-sans text-[11px] leading-normal text-black shadow-inner sm:p-8"
                style={{ fontFamily: "Calibri, Arial, Helvetica, sans-serif" }}
            >
                <div className="mb-2 flex items-center justify-between">
                    <div className="flex items-center gap-6 text-[11px]">
                        <span className="font-semibold underline">Rev.</span>
                        <span className="font-semibold underline">Date</span>
                    </div>
                    <AttachmentBox>Attachment 2</AttachmentBox>
                </div>

                <table className="mb-4 w-full border-collapse border border-black border-solid table-fixed">
                    <tbody>
                        <tr>
                            <td className={woTitleCell}>
                                <span className="text-[12px] font-bold">Title</span>
                                <div className="mt-1 min-h-[1.25rem] whitespace-pre-wrap font-normal">{titleVal || "\u00a0"}</div>
                            </td>
                        </tr>
                    </tbody>
                </table>

                {blocks.map((block, blockIdx) => {
                    const wscCode = String(block.wsc_code || "").trim();
                    const countriesLabel = String(block.subtext || block.region_name || "").trim();
                    const domExp = deriveDomExp(block.region_code);
                    const regionId = block.region_id ? String(block.region_id) : "";
                    const vinCountForRegion = regionId && vinCountByRegion.has(regionId)
                        ? vinCountByRegion.get(regionId)!
                        : (blocks.length === 1 ? globalVinTotal : 0);

                    const blockProcedures = procedures.length > 0
                        ? procedures
                        : [{ description: data.workSummary || "", laborTime: data.laborHours || 0 }];
                    const procRowCount = blockProcedures.length;

                    return (
                        <table
                            key={`${wscCode || "wsc"}-${blockIdx}`}
                            className="mb-6 w-full border-collapse border border-black border-solid table-fixed"
                        >
                            <colgroup>
                                <col className="w-[8%]" />
                                <col className="w-[7%]" />
                                <col className="w-[14%]" />
                                <col className="w-[7%]" />
                                <col className="w-[14%]" />
                                <col className="w-[10%]" />
                                <col className="w-[10%]" />
                                <col className="w-[10%]" />
                                <col className="w-[8%]" />
                                <col className="w-[12%]" />
                            </colgroup>
                            <tbody>
                                <tr>
                                    <td colSpan={10} className={`${woCell} text-base font-bold`}>
                                        {countriesLabel || "Countries"}
                                    </td>
                                </tr>
                                <tr>
                                    <td className={woHeader}>classification</td>
                                    <td className={woHeader}>Model</td>
                                    <td className={woHeader}>Description of failure</td>
                                    <td className={woHeader}>DOM/EXP</td>
                                    <td className={woHeader}>Work Description</td>
                                    <td className={woHeader}>Allowable Labor Time [Hour/unit]</td>
                                    <td className={woHeader}>MFTBC Internal Order</td>
                                    <td className={woHeader}>Distributor warranty order No.</td>
                                    <td className={woHeader}>Number of units</td>
                                    <td className={woHeader}>Administration</td>
                                </tr>
                                {blockProcedures.map((p, i) => (
                                    <tr key={`r${i}`}>
                                        {i === 0 && (
                                            <>
                                                <td rowSpan={procRowCount + 1} className={`${woCell} text-center font-bold align-middle`}>
                                                    {classification}
                                                </td>
                                                <td rowSpan={procRowCount + 1} className={`${woCell} text-center align-middle`}>
                                                    <div className="whitespace-pre-wrap">{model || "\u00a0"}</div>
                                                </td>
                                                <td rowSpan={procRowCount + 1} className={woCell}>
                                                    <div className="whitespace-pre-wrap">{failureDesc || "\u00a0"}</div>
                                                </td>
                                                <td rowSpan={procRowCount + 1} className={`${woCell} text-center align-middle`}>
                                                    {domExp || "\u00a0"}
                                                </td>
                                            </>
                                        )}
                                        <td className={woCell}>
                                            <div className="whitespace-pre-wrap">{p.description || "\u00a0"}</div>
                                        </td>
                                        <td className={`${woCell} text-right align-middle`}>
                                            {p.laborTime != null && p.laborTime !== "" ? `${Number(p.laborTime).toFixed(1)}h` : "\u00a0"}
                                        </td>
                                        <td className={`${woCell} font-mono`}>
                                            {wscCode ? `${wscCode} ${(i + 1) * 10}` : "\u00a0"}
                                        </td>
                                        {i === 0 && (
                                            <>
                                                <td rowSpan={procRowCount} className={`${woCell} text-center align-middle`}>
                                                    {mftbcOrder || (
                                                        <span className="italic text-neutral-500">To be filled by Distributor</span>
                                                    )}
                                                </td>
                                                <td rowSpan={procRowCount + 1} className={`${woCell} text-center align-middle`}>
                                                    {Number(vinCountForRegion) > 0 ? String(vinCountForRegion) : "\u00a0"}
                                                </td>
                                                <td rowSpan={procRowCount + 1} className={`${woCell} text-center align-middle`}>
                                                    2,000yen equivalent local currency
                                                </td>
                                            </>
                                        )}
                                    </tr>
                                ))}
                                <tr>
                                    <td className={woBlue}>Other miscellaneous cost</td>
                                    <td className={woBlue}>Actual time</td>
                                    <td className={woCell}>&nbsp;</td>
                                    <td className={woBlue}>Non OEM parts</td>
                                </tr>
                            </tbody>
                        </table>
                    );
                })}

                <p className="mt-3 text-[10px] italic text-neutral-500">
                    Visual preview of <span className="font-semibold not-italic">002_Template_order (1).xlsx</span>. One
                    block is generated per WSC code linked to the field fix.
                </p>
            </div>
        );
    };

    const renderVinList = () => {
        const totalPages = Math.ceil(vinRows.length / vinsPerPage);
        const startIdx = (vinPage - 1) * vinsPerPage;
        const paginatedVins = vinRows.slice(startIdx, startIdx + vinsPerPage);
        const standardPageRows = paginatedVins.map((r) => normalizeToStandardVinRow(r));

        return (
            <div className="bg-white p-10 shadow-inner min-h-[800px] border border-neutral-200 text-neutral-800 text-[12px] font-sans leading-relaxed mx-auto max-w-[900px]">
                <div className="flex justify-between items-start border-b-2 border-neutral-900 pb-4 mb-6">
                    <div>
                        <h1 className="text-2xl font-black uppercase tracking-tighter italic">Target VIN Population</h1>
                        <p className="text-neutral-500 mt-1 uppercase font-bold text-[10px]">Campaign: {data.name || "Field Fix Campaign"}</p>
                    </div>
                    <div className="text-right">
                        <p className="font-bold border-b border-neutral-900">CFT: {data.cftNumber || "N/A"}</p>
                        <p className="text-[10px] text-neutral-500 mt-1">GEN DATE: {today}</p>
                    </div>
                </div>

                <div className="grid grid-cols-4 gap-4 mb-6 p-4 bg-neutral-50 border border-neutral-200 rounded-xl">
                    <div className="text-center group">
                        <p className="text-2xl font-black text-neutral-900">{vinRows.length}</p>
                        <p className="text-[10px] uppercase text-neutral-500 font-bold">Total VINs</p>
                    </div>
                    <div className="text-center">
                        <p className="text-2xl font-black text-green-600">{vinRows.filter(v => v.Status === 'Completed' || v.status === 'Completed').length}</p>
                        <p className="text-[10px] uppercase text-neutral-500 font-bold">Completed</p>
                    </div>
                    <div className="text-center">
                        <p className="text-2xl font-black text-amber-600">{vinRows.filter(v => v.Status === 'Pending' || v.status === 'Pending' || !v.Status && !v.status).length}</p>
                        <p className="text-[10px] uppercase text-neutral-500 font-bold">Pending</p>
                    </div>
                    <div className="text-center">
                        <p className="text-2xl font-black text-neutral-400">{vinRows.filter(v => v.Status === 'N/A' || v.status === 'N/A').length}</p>
                        <p className="text-[10px] uppercase text-neutral-500 font-bold">Ignored</p>
                    </div>
                </div>

                <div className="rounded-lg border border-neutral-300 overflow-hidden shadow-sm">
                    <StandardVinTable
                        variant="document"
                        rows={standardPageRows}
                        startIndex={startIdx}
                        emptyMessage="No VIN data available for preview"
                    />
                </div>

                {totalPages > 1 && (
                    <div className="flex items-center justify-between mt-4 pt-4 border-t border-neutral-200">
                        <p className="text-[11px] text-neutral-500 font-medium">
                            Records {startIdx + 1} — {Math.min(startIdx + vinsPerPage, vinRows.length)} of {vinRows.length} total
                        </p>
                        <div className="flex items-center gap-1">
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                disabled={vinPage === 1}
                                onClick={() => setVinPage(p => Math.max(1, p - 1))}
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </Button>
                            <div className="flex items-center text-[11px] font-bold px-3 py-1 bg-neutral-100 rounded-md">
                                {vinPage} / {totalPages}
                            </div>
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                                disabled={vinPage === totalPages}
                                onClick={() => setVinPage(p => Math.min(totalPages, p + 1))}
                            >
                                <ChevronRight className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                )}

                <div className="mt-12 pt-4 border-t-2 border-neutral-900 flex justify-between items-start">
                    <p className="italic text-[10px] text-neutral-500 w-2/3">
                        This population list is dynamically generated based on regional filtering criteria.
                        Actual execution should follow the physical VIN check at the service point.
                    </p>
                    <div className="bg-neutral-900 text-white px-3 py-1 font-bold text-[10px] uppercase">
                        End of List
                    </div>
                </div>
            </div>
        );
    };

    const renderUploadedFile = () => {
        const previewUrl = localObjectUrl || serverPreview?.url;
        const displayName = file?.name || serverFileName || "Document";
        const isPdf = file
            ? file.type === "application/pdf" || file.name.endsWith(".pdf")
            : (serverPreview?.mime || "").includes("pdf") || displayName.toLowerCase().endsWith(".pdf");

        if (!previewUrl) {
            return (
                <div className="flex flex-col items-center justify-center p-20 text-slate-400 bg-white rounded-xl border border-dashed">
                    <FileText className="h-12 w-12 mb-4 opacity-20" />
                    <p className="font-bold">
                        {!file && fieldFixId && serverDocumentType ? "Loading preview…" : "No file selected for preview"}
                    </p>
                </div>
            );
        }

        const sizeMb = file ? (file.size / 1024 / 1024).toFixed(2) : null;

        return (
            <div className="bg-white p-12 shadow-inner min-h-[1000px] border border-neutral-200 text-neutral-800 font-sans mx-auto max-w-[800px] flex flex-col relative overflow-hidden">
                <div className="flex justify-between items-start border-b-2 border-neutral-900 pb-6 mb-8">
                    <div className="flex items-center gap-4">
                        <div className="h-14 w-14 bg-neutral-900 flex items-center justify-center rounded-xl text-white shadow-lg">
                            <FileText className="h-7 w-7" />
                        </div>
                        <div>
                            <h1 className="text-xl font-black uppercase tracking-tight text-neutral-900 italic">Technical Document</h1>
                            <p className="text-xs text-neutral-500 font-bold uppercase tracking-widest mt-1">{displayName}</p>
                        </div>
                    </div>
                    <div className="text-right">
                        {sizeMb != null && (
                            <Badge className="bg-slate-100 text-slate-600 border-slate-200 mb-2 font-mono text-[10px] ring-1 ring-slate-200/50">
                                {sizeMb} MB
                            </Badge>
                        )}
                        <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-tighter">Manual Repository Sync</p>
                    </div>
                </div>

                <div className="flex-1 rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 flex items-center justify-center relative min-h-[600px] shadow-inner">
                    {isPdf ? (
                        <iframe src={previewUrl} className="w-full h-full border-0 absolute inset-0" title="PDF Preview" />
                    ) : (
                        <div className="text-center p-12 max-w-sm">
                            <div className="w-24 h-24 bg-white rounded-[2rem] shadow-2xl flex items-center justify-center mx-auto mb-8 ring-1 ring-slate-100/50">
                                <FileText className="h-12 w-12 text-[#D80C0C]" />
                            </div>
                            <h3 className="text-xl font-black text-slate-900 mb-3 tracking-tight">Extended Preview Unavailable</h3>
                            <p className="text-xs text-slate-500 font-medium leading-relaxed px-4">
                                This file format (Excel/Binary) cannot be rendered directly in the live previewer.
                                Please use the secure download action to inspect the document structure locally.
                            </p>
                            <Button variant="outline" className="mt-10 font-bold border-slate-300 bg-white hover:bg-slate-50 rounded-xl px-8" onClick={handleDownload}>
                                <Download className="h-4 w-4 mr-2" /> Download Document
                            </Button>
                        </div>
                    )}
                </div>

                <div className="mt-8 pt-6 border-t border-neutral-100 flex justify-between items-center opacity-60">
                    <div className="flex items-center gap-2">
                        <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                        <span className="text-[10px] font-black uppercase tracking-[0.2em]">Live Sandbox Link Active</span>
                    </div>
                    <p className="text-[10px] font-medium font-mono text-slate-400">Ref: {btoa(displayName).substring(0, 32)}</p>
                </div>
            </div>
        );
    };

    const previewTitle = type.replace("_", " ").toUpperCase();
    const step1Active = type === "cover_letter";
    const step2Active = type === "work_order";
    const draftFilename = type === "cover_letter" ? "Draft_Cover_Letter_v1.pdf" : type === "work_order" ? "002_Template_order (1).xlsx" : "Document_Preview.pdf";
    const confirmLabel = isSequentialFlow
        ? (type === "cover_letter" ? "Confirm & Continue" : "Confirm & Finish")
        : "Mark as Reviewed";

    const handlePrint = () => {
        window.print();
    };

    return (
        <div className="flex flex-col h-full min-h-0 bg-[#f4f5f7]">
            {/* Header: Title, step indicator, close — Figma-aligned */}
            <div className="flex-shrink-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-6">
                    <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wide">
                        PREVIEWING: {previewTitle}
                    </h2>
                    {isSequentialFlow && (
                        <div className="flex items-center gap-3">
                            <div className={`flex items-center gap-2 ${step1Active ? "text-slate-900 font-semibold" : "text-slate-400"}`}>
                                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${step1Active ? "bg-[#D80C0C] text-white" : "bg-slate-100 text-slate-400"}`}>
                                    {step2Active ? <CheckCircle className="h-3.5 w-3.5" /> : "1"}
                                </span>
                                <span className="text-sm">Cover Letter</span>
                            </div>
                            <span className="text-slate-200">|</span>
                            <div className={`flex items-center gap-2 ${step2Active ? "text-slate-900 font-semibold" : "text-slate-400"}`}>
                                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${step2Active ? "bg-[#D80C0C] text-white" : "bg-slate-100 text-slate-400"}`}>2</span>
                                <span className="text-sm">Work Order</span>
                            </div>
                        </div>
                    )}
                </div>
                {onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                        aria-label="Close"
                    >
                        <X className="h-5 w-5" />
                    </button>
                )}
            </div>

            {/* Scrollable content — document clearly readable */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
                <div className="flex w-full min-w-0 flex-col items-stretch py-2">
                    {type === "cover_letter" && renderCoverLetter()}
                    {type === "work_order" && renderWorkOrder()}
                    {type === "vin_list" && renderVinList()}
                    {type === "uploaded_file" && renderUploadedFile()}
                </div>
            </div>

            {/* Footer: filename, Download, Print, Confirm — Figma-aligned */}
            <div className="flex-shrink-0 bg-white border-t border-slate-200 px-6 py-4 flex items-center justify-between gap-4 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
                <div className="flex items-center gap-3 min-w-0">
                    <FileText className="h-4 w-4 text-slate-400 flex-shrink-0" />
                    <span className="text-sm font-medium text-slate-600 truncate">{draftFilename}</span>
                </div>
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" className="h-9 border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5" onClick={handleDownload}>
                        <Download className="h-4 w-4" />
                        Download
                    </Button>
                    <Button variant="outline" size="sm" className="h-9 border-slate-200 text-slate-700 hover:bg-slate-50" onClick={handlePrint}>
                        <Printer className="h-4 w-4" />
                    </Button>
                    {onApprove && (
                        <Button
                            className="h-9 px-6 rounded-lg text-sm font-semibold gap-2 flex-shrink-0"
                            onClick={handleConfirm}
                            disabled={isGenerating}
                        >
                            {isGenerating ? "Generating..." : confirmLabel}
                            {!isGenerating && isSequentialFlow && type === "cover_letter" && <ChevronRight className="h-4 w-4" />}
                            {!isGenerating && !isSequentialFlow && <CheckCircle className="h-4 w-4" />}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
