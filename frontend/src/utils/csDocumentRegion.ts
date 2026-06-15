/**
 * Resolve which region UUID to use for CS-scoped document download / preview.
 * CS artifacts are stored per region; without region_id the API falls back to QM flow.
 */
export function resolveCsDocumentRegionId(options: {
  selectedRegion: { id: string } | null | undefined;
  openRegionId?: string | null;
  validRegions: { id: string }[];
  documentReadyRegionIds?: Iterable<string>;
}): string | null {
  const { selectedRegion, openRegionId, validRegions, documentReadyRegionIds } = options;

  if (selectedRegion?.id) return selectedRegion.id;
  if (openRegionId && validRegions.some((r) => r.id === openRegionId)) return openRegionId;

  if (documentReadyRegionIds) {
    const ready = validRegions.find((r) => {
      for (const id of documentReadyRegionIds) {
        if (id === r.id) return true;
      }
      return false;
    });
    if (ready) return ready.id;
  }

  if (validRegions.length === 1) return validRegions[0].id;
  return null;
}
