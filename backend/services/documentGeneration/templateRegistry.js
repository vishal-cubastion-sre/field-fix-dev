/**
 * Single source of truth for QM field-fix document templates (create_ff_documents / Azure blob).
 * Used by FieldFixService.generateDocument and DocumentController template downloads.
 */

export const TEMPLATE_ENGINE = {
  DOCX: 'docx',
  XLSX: 'xlsx',
};

/** Logical keys for /api/documents/templates/:templateName */
export const DOCUMENT_DOWNLOAD_KEYS = {
  QM_WORK_ORDER: 'QM_WORK_ORDER',
  QM_RECALL_WORK_ORDER: 'QM_RECALL_WORK_ORDER',
  QM_RECALL_COVER_LETTER: 'QM_RECALL_COVER_LETTER',
  QM_COVER_LETTER: 'QM_COVER_LETTER',
  QM_TSB: 'QM_TSB',
  QM_PARTS_LIST: 'QM_PARTS_LIST',
  QM_SAFETY: 'QM_SAFETY',
  QM_INSTALL: 'QM_INSTALL',
};

const RECALL_COVER = '000_Recall Brake Dragging EU_cover letter.docx';
const SERVICE_COVER = 'C00985 SC Notification eCanter Flasher bulb_KTB.docx';
const QM_WORK_ORDER = 'C00985_003 Order 1.xlsx';
const QM_WORK_ORDER_FALLBACK = '002_Recall Brake Dragging EU_order.xlsx';
const CS_COVER = 'C00985 SC Notification eCanter Flasher bulb_KTB 1.docx';
const CS_WORK_ORDER = 'C00985_003 Order 1.xlsx';

const CT_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const CT_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * @param {string} campaignType — DB value e.g. Recall, Service, Fix Before Registration
 * @returns {{ fileName: string, contentType: string, engine: string }}
 */
export function getQmCoverLetterTemplateConfig(campaignType) {
  const isRecall = String(campaignType || '').toLowerCase() === 'recall';
  return {
    fileName: isRecall ? RECALL_COVER : SERVICE_COVER,
    contentType: CT_DOCX,
    engine: TEMPLATE_ENGINE.DOCX,
    fallbackFileName: SERVICE_COVER,
  };
}

/**
 * @param {string} campaignType
 * @returns {{ fileName: string, contentType: string, engine: string }}
 */
export function getQmWorkOrderTemplateConfig(campaignType) {
  return {
    fileName: QM_WORK_ORDER,
    contentType: CT_XLSX,
    engine: TEMPLATE_ENGINE.XLSX,
    fallbackFileName: QM_WORK_ORDER_FALLBACK,
  };
}

/**
 * CS regional cover letter uses the updated CS-authored source file name for
 * template bookkeeping, while the actual output is still rendered server-side
 * to merge live field-fix data reliably.
 * @returns {{ fileName: string, contentType: string, engine: string, fallbackFileName: string }}
 */
export function getCsCoverLetterTemplateConfig() {
  return {
    fileName: CS_COVER,
    contentType: CT_DOCX,
    engine: TEMPLATE_ENGINE.DOCX,
    fallbackFileName: SERVICE_COVER,
  };
}

/**
 * @returns {{ fileName: string, contentType: string, engine: string, fallbackFileName: string }}
 */
export function getCsWorkOrderTemplateConfig() {
  // Same styled XLSX as QM; CS output differs only by region_blocks scoping in renderWorkOrderXlsx.
  return {
    fileName: QM_WORK_ORDER,
    contentType: CT_XLSX,
    engine: TEMPLATE_ENGINE.XLSX,
    fallbackFileName: QM_WORK_ORDER_FALLBACK,
  };
}

/**
 * Resolve static template download name (DocumentController) to file + type.
 * @param {string} templateName — route param
 * @returns {{ filename: string, contentType: string } | null}
 */
export function resolveTemplateDownloadConfig(templateName) {
  switch (templateName) {
    case DOCUMENT_DOWNLOAD_KEYS.QM_WORK_ORDER:
    case DOCUMENT_DOWNLOAD_KEYS.QM_RECALL_WORK_ORDER:
      return { filename: QM_WORK_ORDER, contentType: CT_XLSX };
    case DOCUMENT_DOWNLOAD_KEYS.QM_RECALL_COVER_LETTER:
      return { filename: RECALL_COVER, contentType: CT_DOCX };
    case DOCUMENT_DOWNLOAD_KEYS.QM_COVER_LETTER:
    case DOCUMENT_DOWNLOAD_KEYS.QM_TSB:
    case DOCUMENT_DOWNLOAD_KEYS.QM_PARTS_LIST:
    case DOCUMENT_DOWNLOAD_KEYS.QM_SAFETY:
    case DOCUMENT_DOWNLOAD_KEYS.QM_INSTALL:
      return { filename: SERVICE_COVER, contentType: CT_DOCX };
    default:
      if (String(templateName || '').includes('VIN')) {
        return null;
      }
      return { filename: SERVICE_COVER, contentType: CT_DOCX };
  }
}
