import { useCallback, useEffect, useRef, useState } from "react";
import type { FieldFix } from "../app/App";
import { mapDbToFieldFix } from "../app/App";
import type { DBFieldFix } from "../lib/api";

/**
 * Loads a field-fix detail record by route id with stale-response protection.
 * Clears detail when id changes so prior record UI cannot flash (e.g. same CFT).
 */
export function useFieldFixDetailById(
  id: string | undefined,
  fetchById: (fieldFixId: string) => Promise<DBFieldFix>,
) {
  const [detail, setDetail] = useState<FieldFix | null>(null);
  const [detailLoading, setDetailLoading] = useState(true);
  const requestIdRef = useRef(0);

  const loadDetail = useCallback(
    (fieldFixId: string, options?: { refetch?: boolean }) => {
      const requestId = ++requestIdRef.current;
      if (!options?.refetch) {
        setDetailLoading(true);
      }
      return fetchById(fieldFixId)
        .then((db) => {
          if (requestIdRef.current === requestId) {
            setDetail(mapDbToFieldFix(db));
          }
        })
        .catch(() => {
          if (requestIdRef.current === requestId) {
            setDetail(null);
          }
        })
        .finally(() => {
          if (requestIdRef.current === requestId && !options?.refetch) {
            setDetailLoading(false);
          }
        });
    },
    [fetchById],
  );

  useEffect(() => {
    if (!id) {
      requestIdRef.current += 1;
      setDetail(null);
      setDetailLoading(false);
      return;
    }
    setDetail(null);
    loadDetail(id);
  }, [id, loadDetail]);

  const refetchDetail = useCallback(() => {
    if (!id) return;
    void loadDetail(id, { refetch: true });
  }, [id, loadDetail]);

  return { detail, detailLoading, refetchDetail };
}
