import ExcelJS from "exceljs";

type MergeInfo = { rowspan: number; colspan: number };

function parseCellRef(ref: string): { row: number; col: number } | null {
    const m = /^([A-Z]+)(\d+)$/.exec(ref.trim().toUpperCase());
    if (!m) return null;
    let col = 0;
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
    return { row: Number(m[2]), col };
}

function parseRange(range: string): { top: number; left: number; bottom: number; right: number } | null {
    const parts = range.split(":");
    if (parts.length !== 2) return null;
    const a = parseCellRef(parts[0]);
    const b = parseCellRef(parts[1]);
    if (!a || !b) return null;
    return {
        top: Math.min(a.row, b.row),
        left: Math.min(a.col, b.col),
        bottom: Math.max(a.row, b.row),
        right: Math.max(a.col, b.col),
    };
}

function parsePrintArea(printArea: string | undefined): { top: number; left: number; bottom: number; right: number } | null {
    if (!printArea) return null;
    const sheetPrefix = printArea.indexOf("!");
    const range = sheetPrefix >= 0 ? printArea.slice(sheetPrefix + 1) : printArea;
    return parseRange(range);
}

function buildMergeMaps(merges: string[] | undefined) {
    const master = new Map<string, MergeInfo>();
    const covered = new Set<string>();

    for (const raw of merges || []) {
        const box = parseRange(String(raw));
        if (!box) continue;
        const key = `${box.top}:${box.left}`;
        master.set(key, {
            rowspan: box.bottom - box.top + 1,
            colspan: box.right - box.left + 1,
        });
        for (let r = box.top; r <= box.bottom; r++) {
            for (let c = box.left; c <= box.right; c++) {
                if (r !== box.top || c !== box.left) covered.add(`${r}:${c}`);
            }
        }
    }

    return { master, covered };
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function cellDisplayValue(value: ExcelJS.CellValue): string {
    if (value == null) return "";
    if (value instanceof Date) {
        return value.toLocaleDateString();
    }
    if (typeof value === "object") {
        if ("richText" in value && Array.isArray(value.richText)) {
            return value.richText.map((part) => part.text ?? "").join("");
        }
        if ("text" in value && value.text != null) {
            return String(value.text);
        }
        if ("result" in value && value.result != null) {
            return String(value.result);
        }
        if ("formula" in value) {
            return value.result != null ? String(value.result) : "";
        }
    }
    return String(value);
}

function argbToCss(argb: string | undefined): string | undefined {
    if (!argb || argb.length < 6) return undefined;
    const hex = argb.length === 8 ? argb.slice(2) : argb;
    return `#${hex}`;
}

const THEME_COLOR_KEYS = [
    "lt1",
    "dk1",
    "lt2",
    "dk2",
    "accent1",
    "accent2",
    "accent3",
    "accent4",
    "accent5",
    "accent6",
    "hlink",
    "folHlink",
] as const;

function parseThemePalette(themeXml: string): string[] {
    const palette: string[] = [];
    for (const key of THEME_COLOR_KEYS) {
        const block = themeXml.match(new RegExp(`<a:${key}>[\\s\\S]*?</a:${key}>`))?.[0] || "";
        const srgb = block.match(/<a:srgbClr val="([0-9A-Fa-f]{6})"/)?.[1];
        const sys = block.match(/lastClr="([0-9A-Fa-f]{6})"/)?.[1];
        palette.push((srgb || sys || "000000").toUpperCase());
    }
    return palette;
}

function loadThemePalette(wb: ExcelJS.Workbook): string[] | null {
    const themes = wb.model?.themes as Record<string, string> | undefined;
    if (!themes) return null;
    const xml = themes.theme1 || Object.values(themes)[0];
    return typeof xml === "string" ? parseThemePalette(xml) : null;
}

function applyTint(hex: string, tint: number): string {
    let r = parseInt(hex.slice(0, 2), 16);
    let g = parseInt(hex.slice(2, 4), 16);
    let b = parseInt(hex.slice(4, 6), 16);

    if (tint > 0) {
        r = Math.round(r + (255 - r) * tint);
        g = Math.round(g + (255 - g) * tint);
        b = Math.round(b + (255 - b) * tint);
    } else if (tint < 0) {
        const factor = 1 + tint;
        r = Math.round(r * factor);
        g = Math.round(g * factor);
        b = Math.round(b * factor);
    }

    return [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("");
}

function resolveThemeColor(
    color: Partial<ExcelJS.Color> | undefined,
    themePalette: string[] | null,
): string | undefined {
    if (!color) return undefined;
    if (color.argb) return argbToCss(color.argb);
    if (color.theme != null && themePalette && themePalette[color.theme]) {
        const base = themePalette[color.theme];
        const tinted = color.tint ? applyTint(base, color.tint) : base;
        return `#${tinted}`;
    }
    return undefined;
}

function borderSideCss(side: Partial<ExcelJS.Border> | undefined, themePalette: string[] | null): string {
    if (!side?.style) return "";
    const color = resolveThemeColor(side.color, themePalette) || "#000000";
    const width = side.style === "medium" ? "2px" : side.style === "thick" ? "3px" : "1px";
    return `${width} solid ${color}`;
}

function cellStyleAttr(style: Partial<ExcelJS.Style> | undefined, themePalette: string[] | null): string {
    if (!style) return "";
    const parts: string[] = [];

    if (style.fill?.type === "pattern" && style.fill.pattern === "solid") {
        const bg =
            resolveThemeColor(style.fill.fgColor, themePalette) ||
            resolveThemeColor(style.fill.bgColor, themePalette);
        if (bg) parts.push(`background-color:${bg}`);
    }

    if (style.font?.bold) parts.push("font-weight:bold");
    if (style.font?.italic) parts.push("font-style:italic");
    if (style.font?.underline) parts.push("text-decoration:underline");
    if (style.font?.size) parts.push(`font-size:${style.font.size}pt`);
    if (style.font?.name) parts.push(`font-family:${style.font.name}, Arial, sans-serif`);

    const fontColor = resolveThemeColor(style.font?.color, themePalette);
    if (fontColor) parts.push(`color:${fontColor}`);

    if (style.alignment?.horizontal) {
        parts.push(`text-align:${style.alignment.horizontal}`);
    }
    if (style.alignment?.vertical) {
        const v = style.alignment.vertical === "middle" ? "middle" : style.alignment.vertical;
        parts.push(`vertical-align:${v}`);
    }
    if (style.alignment?.wrapText) {
        parts.push("white-space:pre-wrap;word-break:break-word");
    }

    const b = style.border;
    if (b) {
        const top = borderSideCss(b.top, themePalette);
        const right = borderSideCss(b.right, themePalette);
        const bottom = borderSideCss(b.bottom, themePalette);
        const left = borderSideCss(b.left, themePalette);
        if (top) parts.push(`border-top:${top}`);
        if (right) parts.push(`border-right:${right}`);
        if (bottom) parts.push(`border-bottom:${bottom}`);
        if (left) parts.push(`border-left:${left}`);
    }

    parts.push("padding:4px 6px");
    return parts.join(";");
}

function columnWidthPx(col: ExcelJS.Column | undefined): number | undefined {
    const w = col?.width;
    if (!w || w <= 0) return undefined;
    // Excel "character width" → approximate pixel width for preview.
    return Math.round(w * 7 + 5);
}

function resolveSheetBounds(ws: ExcelJS.Worksheet): { top: number; left: number; bottom: number; right: number } {
    const fromPrint = parsePrintArea(ws.pageSetup?.printArea as string | undefined);
    if (fromPrint) return fromPrint;

    const dims = ws.dimensions;
    if (dims) {
        return {
            top: dims.top,
            left: dims.left,
            bottom: dims.bottom,
            right: dims.right,
        };
    }

    return {
        top: 1,
        left: 1,
        bottom: Math.max(ws.rowCount, 1),
        right: Math.max(ws.columnCount, 1),
    };
}

/**
 * Render an XLSX blob as styled HTML that preserves merges, fills, fonts, and borders.
 * Used for work-order / VIN-list previews so they match the downloaded Excel file.
 */
export async function renderXlsxPreviewHtml(blob: Blob, sheetIndex = 0): Promise<string> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    const ws = wb.worksheets[sheetIndex];
    if (!ws) {
        throw new Error("Workbook has no worksheets");
    }

    const bounds = resolveSheetBounds(ws);
    const themePalette = loadThemePalette(wb);
    const { master, covered } = buildMergeMaps(ws.model.merges as string[] | undefined);

    const colgroup: string[] = [];
    for (let c = bounds.left; c <= bounds.right; c++) {
        const px = columnWidthPx(ws.getColumn(c));
        colgroup.push(px ? `<col style="width:${px}px;min-width:${px}px">` : "<col>");
    }

    const rows: string[] = [];
    for (let r = bounds.top; r <= bounds.bottom; r++) {
        const cells: string[] = [];
        for (let c = bounds.left; c <= bounds.right; c++) {
            const key = `${r}:${c}`;
            if (covered.has(key)) continue;

            const cell = ws.getCell(r, c);
            const merge = master.get(key);
            const text = escapeHtml(cellDisplayValue(cell.value)).replace(/\n/g, "<br/>");
            const style = cellStyleAttr(cell.style, themePalette);
            const mergeAttr = merge
                ? ` rowspan="${merge.rowspan}" colspan="${merge.colspan}"`
                : "";
            cells.push(`<td${mergeAttr}${style ? ` style="${style}"` : ""}>${text || "&nbsp;"}</td>`);
        }
        if (cells.length > 0) {
            rows.push(`<tr>${cells.join("")}</tr>`);
        }
    }

    return [
        `<table class="xlsx-preview-table" style="border-collapse:collapse;table-layout:fixed;width:auto;min-width:100%;background:#fff">`,
        `<colgroup>${colgroup.join("")}</colgroup>`,
        `<tbody>${rows.join("")}</tbody>`,
        `</table>`,
    ].join("");
}
