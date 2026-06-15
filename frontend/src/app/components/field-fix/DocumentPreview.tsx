import { FileText, Download, CheckCircle, Printer, ChevronLeft, ChevronRight, X, Loader2 } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from "react";
import { renderAsync } from "docx-preview";
import mammoth from "mammoth";
import DOMPurify from "dompurify";
import JSZip from "jszip";
import { renderXlsxPreviewHtml } from "../../../utils/renderXlsxPreviewHtml";

import { StandardVinTable } from "./StandardVinTable";
import { normalizeToStandardVinRow } from "./standardVinRow";
import { api, fetchBlobGet, triggerBlobDownload } from "../../../lib/api";
import { toast } from "sonner";
import { parseUuid } from "../../../utils/parseRouteId";
import { getSafeBlobIframeSrc, toSafeBlobPreviewUrl } from "../../../utils/safePreviewUrl";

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
    /**
     * When true (default), load the persisted generated artifact from the API
     * (same source as Download) instead of the HTML mockup.
     */
    preferGeneratedPreview?: boolean;
    /**
     * When true, fetch a live render from the active template (preview=draft) instead
     * of the last saved blob. Use in CS "Preview & confirm" before documents are saved.
     */
    previewDraft?: boolean;
    /** CS regional documents must never fall back to the QM HTML mockup. */
    documentFlow?: "QM" | "CS";
    /** RO portal scope for CS regional preview/download (backend enforces RC release). */
    roRegionId?: string | null;
    portalRole?: "ro" | "gd" | null;
    /** When set, preview/download the exact persisted row (RO shared document). */
    persistedDocumentId?: string | null;
    /** CS cover letter document preferences — gate the VIN table / market name in the live draft. */
    includeVinList?: boolean;
    includeMarketName?: boolean;
}

function formatDateDDMMYYYY(d: Date) {
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
}

function AttachmentBox({ children }: { children: string }) {
    return (
        <span className="inline-block border border-black border-solid bg-white px-2 py-1 text-center text-[10px] font-normal text-black">
            {children}
        </span>
    );
}

const GENERATED_DOC_TYPES = ["cover_letter", "work_order", "vin_list"] as const;

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Client reference DOCXs mark draft fields in red; Word often prints them black. */
const AUTHORING_RED_COLOR_VALS = ["FF0000", "C00000", "C0504D", "E97132", "red"];

async function patchDocxXmlPart(zip: JSZip, partPath: string, patch: (xml: string) => string): Promise<boolean> {
    const file = zip.file(partPath);
    if (!file) return false;
    const xml = await file.async("string");
    const next = patch(xml);
    if (next === xml) return false;
    zip.file(partPath, next);
    return true;
}

function stripAuthoringRedFromXml(xml: string): string {
    let out = xml;
    for (const red of AUTHORING_RED_COLOR_VALS) {
        out = out.replace(new RegExp(`(<w:color\\b[^>]*w:val=")${red}(")`, "gi"), "$1000000$2");
    }
    return out;
}

/**
 * Reference templates keep placeholder/sample text in red for authoring. docx-preview
 * renders that color literally; downloaded Word output matches production (black body text).
 */
async function normalizeAuthoringRedTextForPreview(blob: Blob): Promise<Blob> {
    try {
        const zip = await JSZip.loadAsync(await blob.arrayBuffer());
        let changed = false;
        for (const part of ["word/document.xml", "word/styles.xml", "word/header1.xml", "word/footer1.xml"]) {
            const did = await patchDocxXmlPart(zip, part, stripAuthoringRedFromXml);
            if (did) changed = true;
        }
        if (!changed) return blob;
        return await zip.generateAsync({ type: "blob", mimeType: blob.type || DOCX_MIME });
    } catch {
        return blob;
    }
}

async function prepareCoverLetterBlobForPreview(blob: Blob): Promise<Blob> {
    let out = await deFloatPageAnchoredTablesForPreview(blob);
    out = await normalizeAuthoringRedTextForPreview(out);
    return out;
}

/**
 * The KTB cover-letter template positions the "Necessary Parts" and "Warranty claim
 * Submission" tables as page-anchored FLOATING tables (`<w:tblpPr w:horzAnchor="page">`).
 * Word honours the float and flows the following section headings ("5. Warranty claim
 * Submission", "6. Completion deadline …") above/below the table, so the download looks
 * correct. docx-preview instead lets those headings wrap alongside the floating table,
 * making the text collide with it. We de-float ONLY those page-anchored tables in a COPY
 * of the docx used for the on-screen preview — the downloaded file is never modified, and
 * the top (margin-anchored) header table is left untouched since it already renders well.
 */
async function deFloatPageAnchoredTablesForPreview(blob: Blob): Promise<Blob> {
    try {
        const zip = await JSZip.loadAsync(await blob.arrayBuffer());
        const docFile = zip.file("word/document.xml");
        if (!docFile) return blob;
        const xml = await docFile.async("string");
        const stripped = xml.replace(/<w:tblpPr\b[^>]*\bw:horzAnchor="page"[^>]*\/>/g, "");
        if (stripped === xml) return blob;
        zip.file("word/document.xml", stripped);
        return await zip.generateAsync({ type: "blob", mimeType: blob.type || DOCX_MIME });
    } catch {
        return blob;
    }
}

export function DocumentPreview({ type, data, file, fieldFixId, regionId = null, procedures, vinRows = [], onApprove, onClose, isSequentialFlow = false, serverDocumentType, serverFileName, preferGeneratedPreview = true, previewDraft = false, documentFlow, roRegionId = null, portalRole = null, persistedDocumentId = null, includeVinList = false, includeMarketName = false }: DocumentPreviewProps) {
    const isCsRegional = documentFlow === "CS" || (Boolean(regionId) && !persistedDocumentId);
    /** Live template render (preview=draft). CS regional previews default to draft; QM uses persisted blobs unless previewDraft is set. */
    const effectivePreviewDraft = previewDraft || isCsRegional;
    const today = formatDateDDMMYYYY(new Date());
    const [vinPage, setVinPage] = useState(1);
    const [isGenerating, setIsGenerating] = useState(false);
    const vinsPerPage = 25;

    const [generatedBlob, setGeneratedBlob] = useState<Blob | null>(null);
    const [generatedBlobLoading, setGeneratedBlobLoading] = useState(false);
    /** null = not resolved yet; true = use blob preview; false = fall back to HTML mockup */
    const [generatedBlobReady, setGeneratedBlobReady] = useState<boolean | null>(null);
    const [xlsxPreviewHtml, setXlsxPreviewHtml] = useState<string | null>(null);
    const [coverLetterPreviewHtml, setCoverLetterPreviewHtml] = useState<string | null>(null);
    const [previewError, setPreviewError] = useState<string | null>(null);
    const docxPreviewRef = useRef<HTMLDivElement>(null);

    const localObjectUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
    useEffect(() => {
        return () => {
            if (localObjectUrl) URL.revokeObjectURL(localObjectUrl);
        };
    }, [localObjectUrl]);

    /** MIME only in state — blob object URL lives in a ref (not a React state URL sink). */
    const [serverPreviewMime, setServerPreviewMime] = useState<string | null>(null);
    const serverPreviewBlobUrlRef = useRef<string | null>(null);

    const clearServerPreviewBlob = useCallback(() => {
        if (serverPreviewBlobUrlRef.current) {
            URL.revokeObjectURL(serverPreviewBlobUrlRef.current);
            serverPreviewBlobUrlRef.current = null;
        }
        setServerPreviewMime(null);
    }, []);

    const assignServerPreviewBlob = useCallback((blob: Blob, mime: string) => {
        if (serverPreviewBlobUrlRef.current) {
            URL.revokeObjectURL(serverPreviewBlobUrlRef.current);
            serverPreviewBlobUrlRef.current = null;
        }
        const objectUrl = URL.createObjectURL(blob);
        const safeUrl = toSafeBlobPreviewUrl(objectUrl);
        if (!safeUrl) {
            URL.revokeObjectURL(objectUrl);
            return;
        }
        serverPreviewBlobUrlRef.current = safeUrl;
        setServerPreviewMime(mime);
    }, []);

    const safePdfIframeSrc = useMemo(
        () => getSafeBlobIframeSrc(localObjectUrl, serverPreviewBlobUrlRef.current),
        [localObjectUrl, serverPreviewMime],
    );

    useEffect(() => {
        if (file) {
            clearServerPreviewBlob();
            return () => {};
        }
        const safeFieldFixId = parseUuid(fieldFixId);
        if (!safeFieldFixId || !serverDocumentType) {
            clearServerPreviewBlob();
            return () => {};
        }

        let cancelled = false;

        (async () => {
            try {
                const blob = await fetchBlobGet(
                    `/api/field-fixes/${safeFieldFixId}/documents/${serverDocumentType}/download`,
                    { showGlobalLoader: false },
                );
                if (cancelled) return;
                const mime = blob.type || "application/octet-stream";
                assignServerPreviewBlob(blob, mime);
            } catch {
                if (!cancelled) clearServerPreviewBlob();
            }
        })();

        return () => {
            cancelled = true;
            clearServerPreviewBlob();
        };
    }, [file, fieldFixId, serverDocumentType, clearServerPreviewBlob, assignServerPreviewBlob]);

    /** Load the same persisted file used by Download (not the HTML mockup). */
    useEffect(() => {
        if (!preferGeneratedPreview || file || serverDocumentType) {
            setGeneratedBlob(null);
            setGeneratedBlobReady(null);
            setXlsxPreviewHtml(null);
            return;
        }
        const safeFieldFixId = parseUuid(fieldFixId);
        const safeDocId = parseUuid(persistedDocumentId);
        if (!safeFieldFixId || !GENERATED_DOC_TYPES.includes(type as (typeof GENERATED_DOC_TYPES)[number])) {
            setGeneratedBlob(null);
            setGeneratedBlobReady(null);
            return;
        }

        let cancelled = false;
        setGeneratedBlobLoading(true);
        setGeneratedBlobReady(null);
        setGeneratedBlob(null);
        setXlsxPreviewHtml(null);
        setCoverLetterPreviewHtml(null);
        setPreviewError(null);

        (async () => {
            try {
                const params = new URLSearchParams();
                if (!safeDocId) {
                    if (regionId) params.set("region_id", String(regionId));
                    if (effectivePreviewDraft) params.set("preview", "draft");
                    if (includeVinList) params.set("include_vin_list", "true");
                    if (includeMarketName) params.set("include_market_name", "true");
                }
                if (roRegionId) params.set("rc_region_id", String(roRegionId));
                if (portalRole) params.set("portal_role", String(portalRole));
                const q = params.toString();
                const path = safeDocId
                    ? `/api/field-fixes/${safeFieldFixId}/documents/by-id/${safeDocId}/download`
                    : `/api/field-fixes/${safeFieldFixId}/documents/${type}/download`;
                const blob = await fetchBlobGet(`${path}${q ? `?${q}` : ""}`, { showGlobalLoader: false });
                if (cancelled) return;
                if (blob.size < 128) {
                    throw new Error("Generated document empty or missing");
                }
                setGeneratedBlob(blob);
                setGeneratedBlobReady(true);
            } catch (err) {
                if (!cancelled) {
                    setGeneratedBlob(null);
                    setGeneratedBlobReady(false);
                    setPreviewError(
                        isCsRegional
                            ? "Could not load the CS document preview. Restart the backend and try again."
                            : err instanceof Error ? err.message : "Preview unavailable",
                    );
                }
            } finally {
                if (!cancelled) setGeneratedBlobLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [preferGeneratedPreview, effectivePreviewDraft, isCsRegional, file, serverDocumentType, fieldFixId, type, regionId, roRegionId, portalRole, persistedDocumentId, includeVinList, includeMarketName]);

    useLayoutEffect(() => {
        if (!generatedBlob || generatedBlobReady !== true) {
            setXlsxPreviewHtml(null);
            setCoverLetterPreviewHtml(null);
            return;
        }
        if (type === "cover_letter") {
            setXlsxPreviewHtml(null);
            setCoverLetterPreviewHtml(null);
            setPreviewError(null);
            const el = docxPreviewRef.current;
            if (!el) return;
            el.innerHTML = "";

            void (async () => {
                try {
                    // docx-preview renders full Word fidelity (fonts, borders, margins,
                    // page size) — required so the CS letter matches the C00985 reference
                    // exactly. Mammoth is only a semantic-HTML fallback if this throws.
                    const previewBlob = await prepareCoverLetterBlobForPreview(generatedBlob);
                    await renderAsync(previewBlob, el, undefined, {
                        className: "docx-preview-sandbox",
                        inWrapper: true,
                        ignoreWidth: false,
                        ignoreHeight: false,
                        breakPages: true,
                        renderHeaders: true,
                        renderFooters: true,
                        useBase64URL: true,
                    });
                } catch {
                    try {
                        const buf = await generatedBlob.arrayBuffer();
                        const result = await mammoth.convertToHtml({ arrayBuffer: buf });
                        setCoverLetterPreviewHtml(DOMPurify.sanitize(result.value));
                        el.innerHTML = "";
                    } catch {
                        setPreviewError(
                            isCsRegional
                                ? "The CS cover letter was generated but could not be displayed in the browser. Use Download to open it in Word."
                                : "Cover letter preview could not be rendered.",
                        );
                        setGeneratedBlobReady(false);
                    }
                }
            })();
            return;
        }
        if (type === "work_order" || type === "vin_list") {
            void (async () => {
                try {
                    const html = await renderXlsxPreviewHtml(generatedBlob);
                    setXlsxPreviewHtml(html);
                } catch {
                    setXlsxPreviewHtml(null);
                }
            })();
        }
    }, [generatedBlob, generatedBlobReady, type, isCsRegional]);

    const wantsGeneratedPreview =
        preferGeneratedPreview &&
        !file &&
        !serverDocumentType &&
        GENERATED_DOC_TYPES.includes(type as (typeof GENERATED_DOC_TYPES)[number]) &&
        !!parseUuid(fieldFixId);

    const handleDownload = () => {
        if (file) {
            triggerBlobDownload(file, file.name);
            return;
        }

        // Best path: the preview already rendered the real file into memory, so
        // download exactly that (no second round-trip / regeneration needed).
        if (generatedBlob && generatedBlobReady === true) {
            const ext = type === "cover_letter" ? "docx" : "xlsx";
            const idPart = (parseUuid(fieldFixId) || "draft").slice(0, 8);
            const name =
                serverFileName && serverFileName.trim() !== ""
                    ? serverFileName
                    : `${type}_${idPart}.${ext}`;
            triggerBlobDownload(generatedBlob, name);
            return;
        }

        const safeFieldFixId = parseUuid(fieldFixId);
        if (safeFieldFixId && serverDocumentType) {
            void (async () => {
                try {
                    await api.fieldFixes.downloadStoredDocumentToFile(
                        safeFieldFixId,
                        serverDocumentType,
                        serverFileName || "document",
                    );
                } catch (err) {
                    console.error("Document download failed", err);
                    toast.error("Could not download this document. Please try again.");
                }
            })();
            return;
        }

        const safeFieldFixIdForGen = parseUuid(fieldFixId);
        if (!safeFieldFixIdForGen) {
            toast.error("Save the field fix first, then download the generated document.");
            return;
        }
        if (type !== "cover_letter" && type !== "work_order" && type !== "vin_list") {
            return;
        }
        void (async () => {
            try {
                await api.fieldFixes.downloadDocumentToFile(safeFieldFixIdForGen, type, {
                    regionId: regionId ?? undefined,
                    roRegionId: roRegionId ?? undefined,
                    portalRole: portalRole ?? undefined,
                    // Match the in-flight preview: render live from the active
                    // template + current data instead of requiring a persisted doc.
                    previewDraft: effectivePreviewDraft,
                    includeVinList,
                    includeMarketName,
                });
            } catch (err) {
                console.error("Document download failed", err);
                toast.error(
                    "Could not generate this document for download. Make sure the field fix has VINs and the required details, then try again.",
                );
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

    const renderGeneratedDocument = () => {
        if (generatedBlobLoading || generatedBlobReady === null) {
            return (
                <div className="flex flex-col items-center justify-center p-16 text-slate-500 bg-white rounded-xl border border-dashed border-slate-200">
                    <Loader2 className="h-8 w-8 animate-spin mb-3 text-[#D80C0C]" />
                    <p className="text-sm font-medium">Loading generated document…</p>
                </div>
            );
        }

        if (type === "cover_letter") {
            if (coverLetterPreviewHtml) {
                return (
                    <div
                        id="document-preview-content"
                        className="bg-white mx-auto shadow-sm border border-slate-200 overflow-auto max-w-full min-h-[480px] p-4 sm:p-6 cs-cover-letter-mammoth-preview text-[11px] leading-normal text-black [&_*]:text-black [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-1.5 [&_td]:py-0.5"
                        dangerouslySetInnerHTML={{ __html: coverLetterPreviewHtml }}
                    />
                );
            }
            return (
                <div
                    id="document-preview-content"
                    className="bg-slate-100 w-full overflow-auto min-h-[480px] py-4 text-black [&_.docx-wrapper]:bg-transparent [&_.docx-wrapper]:p-0 [&_.docx-wrapper]:flex [&_.docx-wrapper]:flex-col [&_.docx-wrapper]:items-center [&_.docx-wrapper]:text-black [&_.docx-wrapper_*]:!text-black [&_.docx-wrapper>section.docx]:shadow-md [&_.docx-wrapper>section.docx]:my-2 [&_.docx-wrapper>section.docx]:bg-white [&_.docx-wrapper>section.docx]:shrink-0"
                >
                    <div ref={docxPreviewRef} className="docx-preview-host w-fit min-w-full text-black [&_*]:!text-black" />
                </div>
            );
        }

        if (type === "work_order" || type === "vin_list") {
            if (!xlsxPreviewHtml) {
                return (
                    <div className="flex flex-col items-center justify-center p-12 text-slate-500 bg-white rounded-xl border border-dashed">
                        <FileText className="h-10 w-10 mb-3 opacity-30" />
                        <p className="text-sm font-medium">Spreadsheet preview unavailable</p>
                        <p className="text-xs text-slate-400 mt-1">Use Download to open the file locally.</p>
                    </div>
                );
            }
            return (
                <div
                    id="document-preview-content"
                    className="bg-slate-100 w-full overflow-auto min-h-[480px] py-4"
                >
                    <div
                        className="generated-xlsx-preview mx-auto w-fit min-w-full bg-white px-2 py-3 shadow-sm [&_.xlsx-preview-table_td]:box-border"
                        dangerouslySetInnerHTML={{
                            __html: DOMPurify.sanitize(xlsxPreviewHtml, { ADD_ATTR: ["style"] }),
                        }}
                    />
                </div>
            );
        }

        return null;
    };

    const renderPreviewUnavailable = () => (
        <div className="flex flex-col items-center justify-center p-12 text-slate-600 bg-white rounded-xl border border-dashed border-slate-300 min-h-[320px]">
            <FileText className="h-10 w-10 mb-3 opacity-40" />
            <p className="text-sm font-medium text-center max-w-md">
                {previewError || "Document preview is unavailable."}
            </p>
            {isCsRegional && fieldFixId && type !== "uploaded_file" && (
                <p className="text-xs text-slate-500 mt-2 text-center max-w-md">
                    CS documents use the KTB notification template (not the QM cover letter layout).
                    Use Download to open the generated file in Word if the inline preview fails.
                </p>
            )}
        </div>
    );

    /**
     * QM cover letter live-preview — matches the raw Word-document layout:
     * no shading, single black hairline borders, vertical rotated labels for
     * the "Warranty claim", "Necessary Parts" and "Treatment of old parts"
     * row groups, `[Text Box]` placeholders inside data cells, and a tight
     * fixed-width canvas so the preview reads like a real document instead of
     * stretching across the whole modal.
     */
    const renderCoverLetter = () => {
        const v = (val: unknown) => (val == null || val === "" ? "" : String(val));
        const cftNo = v(data.cftNumber);
        const cftTeam = v(data.cftType);
        const title = v(data.name);
        const model = v(data.vehicleModelName);
        const vinCount = Number(data.totalVINs) || 0;
        const failureDesc = (v(data.workDescription).trim() || v(data.workSummary).trim()) || "—";
        const workDesc = v(data.workSummary).trim() || failureDesc;
        const manufacturerKey = v(data.manufacturerKey).trim() || v(data.modelCode).trim() || "";
        const ecTypeApproval = v(data.ecTypeApproval).trim();

        const letterDateRaw = data.qmReleaseDate ?? data.targetEndDate ?? new Date();
        const ld = letterDateRaw instanceof Date ? letterDateRaw : new Date(String(letterDateRaw));
        const letterDate = Number.isNaN(ld.getTime())
            ? ""
            : `${String(ld.getDate()).padStart(2, "0")}.${String(ld.getMonth() + 1).padStart(2, "0")}.${ld.getFullYear()}`;

        // Country count label "(N countries)" — best effort from the loaded VIN rows.
        const countrySet = new Set<string>();
        for (const row of Array.isArray(vinRows) ? vinRows : []) {
            const c =
                (row as Record<string, unknown>).country_name ??
                (row as Record<string, unknown>).countryName ??
                (row as Record<string, unknown>).country ??
                "";
            const s = typeof c === "string" ? c.trim() : "";
            if (s) countrySet.add(s);
        }
        const countryLabel = countrySet.size > 0
            ? `(${countrySet.size} ${countrySet.size === 1 ? "country" : "countries"})`
            : "";

        // Raw Word-style cells: 1px solid black, white background, no shading.
        const cBase = "border border-black border-solid align-top text-[11px] leading-snug p-1.5";
        const cLabel = `${cBase} font-bold`;
        const cValue = `${cBase} whitespace-pre-wrap`;
        const cCenter = `${cBase} text-center`;
        const cHeader = `${cBase} font-bold text-center align-middle`;
        // Narrow side-column with rotated bold label, ~36px wide as in the reference doc.
        const vLabelCell = `${cBase} font-bold text-center align-middle w-[36px] min-w-[36px] max-w-[36px] p-0`;

        const VLabel = ({ children }: { children: string }) => (
            <div className="flex h-full w-full items-center justify-center py-1">
                <span
                    className="block whitespace-nowrap text-center text-[11px] font-bold leading-tight tracking-tight"
                    style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                >
                    {children}
                </span>
            </div>
        );

        const TextBox = () => (
            <span className="inline-block border border-black border-solid px-1.5 py-0.5 text-[10px] font-normal">[Text Box]</span>
        );

        return (
            <div
                id="document-preview-content"
                className="mx-auto w-full max-w-[760px] bg-white p-4 text-black sm:p-6"
                style={{ fontFamily: "Calibri, Arial, Helvetica, sans-serif" }}
            >
                {/* Intro line — matches the reference Word doc */}
                <p className="mb-2 text-[11px]">
                    Please make necessary arrangements for the modification work as follows.
                </p>

                {/* Main detail table */}
                <table className="w-full border-collapse table-fixed text-[11px]">
                    <colgroup>
                        <col style={{ width: "36px" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "26%" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "auto" }} />
                    </colgroup>
                    <tbody>
                        <tr>
                            <td className={cLabel} colSpan={2}>CFT No.</td>
                            <td className={cValue}>{cftNo || "\u00a0"}</td>
                            <td className={cLabel}>CFT Team</td>
                            <td className={cValue} colSpan={2}>{cftTeam || "\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cLabel} colSpan={2}>Title</td>
                            <td className={cValue} colSpan={4}>{title || "\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cLabel} colSpan={2}>Model</td>
                            <td className={cValue}>{model || "\u00a0"}</td>
                            <td className={cLabel}>Number of<br/>Affected Vehicles</td>
                            <td className={cValue} colSpan={2}>
                                Total: {vinCount} units {countryLabel}&nbsp;&nbsp;See attachment 1
                            </td>
                        </tr>
                        <tr>
                            <td className={cLabel} colSpan={2}>Description<br/>of failure</td>
                            <td className={cValue} colSpan={4}>{failureDesc}</td>
                        </tr>
                        <tr>
                            <td className={cLabel} colSpan={2}>Effective<br/>timing</td>
                            <td className={cValue}>{letterDate || "\u00a0"}</td>
                            <td className={cLabel}>Description<br/>of work</td>
                            <td className={cValue} colSpan={2}>{workDesc}</td>
                        </tr>
                        <tr>
                            <td className={cLabel} colSpan={2}>Manufacturer Key</td>
                            <td className={cValue}>{manufacturerKey || "\u00a0"}</td>
                            <td className={cLabel}>EC type<br/>approval</td>
                            <td className={cValue} colSpan={2}>{ecTypeApproval || "\u00a0"}</td>
                        </tr>

                        {/* Warranty claim block — vertical label + 1 header + 3 data rows */}
                        <tr>
                            <td className={vLabelCell} rowSpan={4}><VLabel>Warranty claim</VLabel></td>
                            <td className={cHeader} colSpan={2}>Work Description</td>
                            <td className={cHeader}>MFTBC Internal Order</td>
                            <td className={cHeader}>Allowable Labor Time<br/>[Hour/unit]</td>
                            <td className={cHeader}>Distributor warranty<br/>order No.</td>
                        </tr>
                        <tr>
                            <td className={cValue} colSpan={2}><TextBox /></td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cValue} colSpan={2}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cValue} colSpan={2}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>

                        {/* Work procedure pointer */}
                        <tr>
                            <td className={cLabel} colSpan={2}>Work procedure</td>
                            <td className={cValue} colSpan={4}><TextBox /></td>
                        </tr>

                        {/* Necessary Parts block — vertical label + inner 8-col grid */}
                        <tr>
                            <td className={vLabelCell} rowSpan={5}><VLabel>Necessary Parts</VLabel></td>
                            <td className={cHeader}>No</td>
                            <td className={cHeader}>Parts no.</td>
                            <td className={cHeader}>Parts name</td>
                            <td className={cHeader}>Quantity/vehicle</td>
                            <td className={cHeader}>
                                <div className="grid grid-cols-3 gap-0 text-[10px]">
                                    <span>Number<br/>of units</span>
                                    <span className="border-l border-black px-0.5">Quantity</span>
                                    <span className="border-l border-black px-0.5">Delivery<br/>time / note</span>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td className={cCenter}>1</td>
                            <td className={cValue}><TextBox /></td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cCenter}>2</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cCenter}>3</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>
                        <tr>
                            <td className={cLabel}>Supply<br/>method</td>
                            <td className={cValue} colSpan={3}>Kit to be ordered via D2S</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>

                        {/* Treatment of old parts + 4-slot signature grid */}
                        <tr>
                            <td className={vLabelCell} rowSpan={2}><VLabel>Treatment of old parts</VLabel></td>
                            <td className={cValue} colSpan={2}>
                                <div>1.Disposal&nbsp;(&nbsp;&nbsp;&nbsp;✓&nbsp;&nbsp;&nbsp;)</div>
                                <div>2.Return&nbsp;&nbsp;&nbsp;(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</div>
                                <div>3.Other&nbsp;&nbsp;&nbsp;(&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;)</div>
                            </td>
                            <td className={vLabelCell}><VLabel>QMM L3</VLabel></td>
                            <td className={vLabelCell}><VLabel>QMM L4</VLabel></td>
                            <td className={cValue}>
                                <div className="grid grid-cols-2 gap-0">
                                    <div className="text-center"><VLabel>PST L4</VLabel></div>
                                    <div className="border-l border-black border-solid text-center"><VLabel>FA staff</VLabel></div>
                                </div>
                            </td>
                        </tr>
                        <tr>
                            <td className={cValue} colSpan={2}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                            <td className={cValue}>{"\u00a0"}</td>
                        </tr>
                    </tbody>
                </table>

                {/* Checklist — matches the reference doc */}
                <div className="mt-3 space-y-0.5 text-[11px]">
                    <div className="flex items-center gap-2">
                        <span aria-hidden className="inline-flex h-3.5 w-3.5 items-center justify-center border border-black border-solid bg-white text-[10px] leading-none">✓</span>
                        CS TA/SCF checked
                    </div>
                    <div className="flex items-center gap-2">
                        <span aria-hidden className="inline-flex h-3.5 w-3.5 items-center justify-center border border-black border-solid bg-white text-[10px] leading-none">✓</span>
                        D2S 5 items checked
                    </div>
                </div>

                {/* Revision history table — header row + sub-header + 5 empty rows */}
                <table className="mt-4 w-full border-collapse table-fixed text-[11px]">
                    <colgroup>
                        <col style={{ width: "7%" }} />
                        <col style={{ width: "43%" }} />
                        <col style={{ width: "14%" }} />
                        <col style={{ width: "9%" }} />
                        <col style={{ width: "9%" }} />
                        <col style={{ width: "9%" }} />
                        <col style={{ width: "9%" }} />
                    </colgroup>
                    <tbody>
                        <tr>
                            <td className={cHeader} rowSpan={2}>Rev</td>
                            <td className={cHeader} rowSpan={2}>Contents of the revision</td>
                            <td className={cHeader} rowSpan={2}>Date</td>
                            <td className={cHeader} colSpan={4}>Signature</td>
                        </tr>
                        <tr>
                            <td className={cHeader}>QMM L3</td>
                            <td className={cHeader}>QMM L4</td>
                            <td className={cHeader}>PST L4</td>
                            <td className={cHeader}>FA staff</td>
                        </tr>
                        {[1, 2, 3, 4, 5].map((i) => (
                            <tr key={i}>
                                <td className={cValue}>{"\u00a0"}</td>
                                <td className={cValue}>{"\u00a0"}</td>
                                <td className={cValue}>{"\u00a0"}</td>
                                <td className={cValue}>{"\u00a0"}</td>
                                <td className={cValue}>{"\u00a0"}</td>
                                <td className={cValue}>{"\u00a0"}</td>
                                <td className={cValue}>{"\u00a0"}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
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
        const previewUrl = safePdfIframeSrc;
        const displayName = file?.name || serverFileName || "Document";
        const isPdf = file
            ? file.type === "application/pdf" || file.name.endsWith(".pdf")
            : (serverPreviewMime || "").includes("pdf") || displayName.toLowerCase().endsWith(".pdf");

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
                    {isPdf && previewUrl ? (
                        <iframe src={previewUrl} className="w-full h-full border-0 absolute inset-0" title="PDF Preview" />
                    ) : !isPdf ? (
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
                    ) : (
                        <div className="text-center p-12 text-slate-500 text-sm">Preview unavailable for this document.</div>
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
    const draftFilename =
        generatedBlobReady === true
            ? type === "cover_letter"
                ? "Cover_Letter.docx"
                : type === "work_order"
                  ? "Work_Order.xlsx"
                  : type === "vin_list"
                    ? "VIN_List.xlsx"
                    : "Document"
            : type === "cover_letter"
              ? "Draft_Cover_Letter_v1.pdf"
              : type === "work_order"
                ? "002_Template_order (1).xlsx"
                : "Document_Preview.pdf";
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
                    {wantsGeneratedPreview ? (
                        generatedBlobReady === false ? renderPreviewUnavailable() : renderGeneratedDocument()
                    ) : isCsRegional ? (
                        renderPreviewUnavailable()
                    ) : (
                        <>
                            {type === "cover_letter" && renderCoverLetter()}
                            {type === "work_order" && renderWorkOrder()}
                            {type === "vin_list" && renderVinList()}
                            {type === "uploaded_file" && renderUploadedFile()}
                        </>
                    )}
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
