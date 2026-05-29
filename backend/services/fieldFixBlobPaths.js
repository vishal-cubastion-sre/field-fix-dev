/** Blob path prefix for Word/Excel field-fix templates (seed with scripts/seed-field-fix-templates-to-blob.js). */
export const FIELD_FIX_TEMPLATE_PREFIX = 'templates/field-fix';

export function fieldFixTemplateBlobPath(fileName) {
  const safe = String(fileName || '').replace(/\\/g, '/').replace(/^\/+/, '');
  return `${FIELD_FIX_TEMPLATE_PREFIX}/${safe}`;
}
