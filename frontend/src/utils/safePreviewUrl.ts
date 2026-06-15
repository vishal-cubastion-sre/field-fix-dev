/**
 * Only blob: URLs created locally (e.g. URL.createObjectURL) may be used in iframe/img src.
 * Blocks javascript:, data:, and remote https: URLs from reaching DOM sinks.
 */
export function toSafeBlobPreviewUrl(raw: string | null | undefined): string | null {
  if (raw == null || raw === '') return null;
  const trimmed = String(raw).trim();
  if (!trimmed.toLowerCase().startsWith('blob:')) return null;
  return trimmed;
}

/** First allowlisted blob: URL from candidates (for iframe/object src). */
export function getSafeBlobIframeSrc(
  ...candidates: Array<string | null | undefined>
): string | null {
  for (const candidate of candidates) {
    const safe = toSafeBlobPreviewUrl(candidate);
    if (safe) return safe;
  }
  return null;
}

/** Safe filename for `<a download>` (no path segments or control chars). */
export function sanitizeDownloadFileName(raw: string | null | undefined): string {
  const base = String(raw ?? 'download')
    .replace(/[\r\n"\\/]/g, '_')
    .trim()
    .replace(/[^\w.\- ()[\]]+/g, '_')
    .slice(0, 200);
  return base || 'download';
}
