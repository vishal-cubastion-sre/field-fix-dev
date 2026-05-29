/**
 * Truncate a long country/region list for summary cards (show first N + overflow count).
 */
export function formatCountryListPreview(
  names: string[],
  maxVisible = 3,
): { visible: string[]; overflow: number; fullLabel: string } {
  const cleaned = Array.from(
    new Set(
      (names || [])
        .map((s) => String(s || "").trim())
        .filter(Boolean),
    ),
  );
  const fullLabel = cleaned.join(", ");
  if (cleaned.length <= maxVisible) {
    return { visible: cleaned, overflow: 0, fullLabel };
  }
  return {
    visible: cleaned.slice(0, maxVisible),
    overflow: cleaned.length - maxVisible,
    fullLabel,
  };
}
