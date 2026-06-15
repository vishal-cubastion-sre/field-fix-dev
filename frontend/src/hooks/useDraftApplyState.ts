import { useCallback, useState } from "react";

export function useDraftApplyState<T extends Record<string, unknown>>(initial: T) {
  const [applied, setApplied] = useState<T>(initial);
  const [draft, setDraft] = useState<T>(initial);

  const syncDraftFromApplied = useCallback(() => {
    setDraft(applied);
  }, [applied]);

  const apply = useCallback(
    (next?: T) => {
      const merged = next ?? draft;
      setApplied(merged);
      setDraft(merged);
      return merged;
    },
    [draft],
  );

  const patchDraft = useCallback((patch: Partial<T>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const patchApplied = useCallback((patch: Partial<T>) => {
    setApplied((prev) => {
      const next = { ...prev, ...patch };
      setDraft(next);
      return next;
    });
  }, []);

  const clearAll = useCallback(() => {
    setApplied(initial);
    setDraft(initial);
  }, [initial]);

  const clearKey = useCallback(
    (key: keyof T, emptyValue?: T[keyof T]) => {
      const empty = (emptyValue !== undefined ? emptyValue : "") as T[keyof T];
      setApplied((prev) => ({ ...prev, [key]: empty }));
      setDraft((prev) => ({ ...prev, [key]: empty }));
    },
    [],
  );

  const isActive = useCallback(
    (key: keyof T) => {
      const v = applied[key];
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === "number") return v !== 0 && v !== null && v !== undefined;
      return v !== "" && v != null && v !== undefined;
    },
    [applied],
  );

  const hasAnyActive = useCallback(() => {
    return (Object.keys(applied) as (keyof T)[]).some((k) => isActive(k));
  }, [applied, isActive]);

  return {
    applied,
    draft,
    setDraft,
    setApplied,
    syncDraftFromApplied,
    apply,
    patchDraft,
    patchApplied,
    clearAll,
    clearKey,
    isActive,
    hasAnyActive,
  };
}
