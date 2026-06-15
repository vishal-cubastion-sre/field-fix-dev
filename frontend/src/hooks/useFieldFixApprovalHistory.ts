import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApprovalHistoryEntry } from "../lib/api";

/**
 * Loads approval history for a field fix with reset-on-id-change and stale guards.
 */
export function useFieldFixApprovalHistory(fieldFixId: string | undefined) {
  const [approvalHistory, setApprovalHistory] = useState<ApprovalHistoryEntry[]>([]);
  const requestIdRef = useRef(0);

  const fetchApprovalHistory = useCallback(() => {
    if (!fieldFixId) {
      setApprovalHistory([]);
      return;
    }
    const requestId = ++requestIdRef.current;
    return api.fieldFixes
      .getApprovalHistory(fieldFixId)
      .then((data) => {
        if (requestIdRef.current === requestId) {
          setApprovalHistory(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {
        if (requestIdRef.current === requestId) {
          setApprovalHistory([]);
        }
      });
  }, [fieldFixId]);

  useEffect(() => {
    requestIdRef.current += 1;
    setApprovalHistory([]);
    fetchApprovalHistory();
  }, [fetchApprovalHistory]);

  return { approvalHistory, fetchApprovalHistory };
}
