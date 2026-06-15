import { useEffect, useState } from "react";
import { mapDbToFieldFix, type FieldFix } from "../app/App";
import { api } from "../lib/api";
import type { FieldFixPagedScope } from "./useFieldFixPagedQuery";

/**
 * Loads lightweight field-fix rows for dashboard widgets (campaign charts, filters).
 * Uses /widget-summary (no VIN LATERAL joins). Kept separate from the paged list.
 */
export function useDashboardWidgetFieldFixes(listScope: FieldFixPagedScope) {
  const [fieldFixes, setFieldFixes] = useState<FieldFix[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const roRegion = listScope.portalRole === "ro" ? listScope.roRegionId || undefined : undefined;
    const gdCountry = listScope.portalRole === "gd" ? listScope.gdCountry || undefined : undefined;

    void api.fieldFixes
      .getWidgetSummary({
        portal_role: listScope.portalRole,
        rc_region_id: roRegion,
        gd_country: gdCountry,
      })
      .then((data) => {
        if (!cancelled) setFieldFixes(data.map(mapDbToFieldFix));
      })
      .catch(() => {
        if (!cancelled) setFieldFixes([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [listScope.portalRole, listScope.roRegionId, listScope.gdCountry]);

  return { fieldFixes, loading };
}
