/**
 * Canonical Excel styles for QM/CS work-order tables.
 * Used as fallbacks when the source template is the plain seed XLSX (no theme fills).
 * Matches create_ff_documents/C00985_003 Order 1.xlsx.
 */

const THIN_BORDER = {
  style: 'thin',
  color: { argb: 'FF000000' },
};

export const WORK_ORDER_TABLE_BORDER = {
  top: THIN_BORDER,
  left: THIN_BORDER,
  bottom: THIN_BORDER,
  right: THIN_BORDER,
};

export const WORK_ORDER_HEADER_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF002060' },
  bgColor: { argb: 'FF002060' },
};

export const WORK_ORDER_HEADER_FONT = {
  bold: true,
  size: 12,
  color: { argb: 'FFFFFFFF' },
  name: 'Arial',
};

/**
 * Minimal font override that forces a legible white, bold header without
 * discarding the template's own font name/size. Merged over the template font.
 */
export const WHITE_HEADER_FONT_PATCH = {
  bold: true,
  color: { argb: 'FFFFFFFF' },
};

export const WORK_ORDER_BANNER_FONT = {
  bold: true,
  size: 16,
  name: 'Arial',
};

export const WORK_ORDER_DATA_FONT = {
  size: 12,
  name: 'Arial',
};

export const WORK_ORDER_SUB_FONT = {
  bold: true,
  size: 12,
  name: 'Arial',
};

function hasSolidFill(style) {
  return style?.fill?.type === 'pattern' && style?.fill?.pattern === 'solid';
}

function hasTableBorder(style) {
  const b = style?.border;
  return Boolean(b && (b.top || b.left || b.right || b.bottom));
}

function mergeStyle(base, patch) {
  return {
    ...base,
    ...patch,
    font: { ...(base?.font || {}), ...(patch.font || {}) },
    alignment: { ...(base?.alignment || {}), ...(patch.alignment || {}) },
    border: patch.border || base?.border || WORK_ORDER_TABLE_BORDER,
    fill: patch.fill || base?.fill,
  };
}

/** Build style bundle from template anchors, applying reference fallbacks when needed. */
export function resolveWorkOrderStyles(ws) {
  const styleHeaderRaw = clonePlain(ws.getCell('B7').style);
  const styleHeaderAdminRaw = clonePlain(ws.getCell('K7').style);
  const styleDataRaw = clonePlain(ws.getCell('B8').style);
  const styleSubRaw = clonePlain(ws.getCell('F11').style);
  const styleCountriesRaw = clonePlain(ws.getCell('B6').style);
  const styleTitleRaw = clonePlain(ws.getCell('B4').style);

  // The header band has a dark fill, so the text MUST stay white/bold even when
  // the uploaded template carries its own solid fill (its native font color is
  // often dark and becomes invisible on the navy band). Preserve the template's
  // fill/border but force a legible white header font.
  const headerBase = hasSolidFill(styleHeaderRaw)
    ? mergeStyle(styleHeaderRaw, { font: WHITE_HEADER_FONT_PATCH })
    : mergeStyle(styleHeaderRaw, {
        fill: WORK_ORDER_HEADER_FILL,
        font: WORK_ORDER_HEADER_FONT,
        alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
        border: WORK_ORDER_TABLE_BORDER,
      });

  return {
    styleHeader: headerBase,
    styleHeaderAdmin: hasSolidFill(styleHeaderAdminRaw)
      ? mergeStyle(styleHeaderAdminRaw, { font: WHITE_HEADER_FONT_PATCH })
      : { ...headerBase },
    styleData: mergeStyle(styleDataRaw, {
      font: WORK_ORDER_DATA_FONT,
      alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
      // Keep template borders when present; only add thin borders for plain seed templates.
      ...(hasTableBorder(styleDataRaw) ? {} : { border: WORK_ORDER_TABLE_BORDER }),
    }),
    styleSub: mergeStyle(styleSubRaw, {
      font: WORK_ORDER_SUB_FONT,
      alignment: { vertical: 'middle', horizontal: 'center', wrapText: true },
      ...(hasTableBorder(styleSubRaw) ? {} : { border: WORK_ORDER_TABLE_BORDER }),
    }),
    styleCountries: mergeStyle(styleCountriesRaw, {
      font: WORK_ORDER_BANNER_FONT,
      alignment: { vertical: 'middle', horizontal: 'left', wrapText: false },
    }),
    styleTitle: styleTitleRaw,
  };
}

function clonePlain(style) {
  return JSON.parse(JSON.stringify(style || {}));
}
