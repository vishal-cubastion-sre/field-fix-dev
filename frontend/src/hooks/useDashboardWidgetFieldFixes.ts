import { useEffect, useState } from "react";
import { mapDbToFieldFix, type FieldFix } from "../app/App";
import { api } from "../lib/api";
import type { FieldFixPagedScope } from "./useFieldFixPagedQuery";

/**
 * Loads field fixes for dashboard charts/tables that still aggregate client-side
 * (campaign comparison, budget monitoring cards). Kept separate from the paged
 * Field Fix List to avoid loading the full list on every app navigation.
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
      .getAll(roRegion, gdCountry, listScope.portalRole)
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
