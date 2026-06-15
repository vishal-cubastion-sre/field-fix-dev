import { useTranslation } from "react-i18next";
import type { ApprovalHistoryEntry } from "../../../lib/api";

/** Approval-history `role` is written upper-cased by the backend (see
 *  FieldFixService.approveFieldFix → `roleLabel = role.replace(/_/g, ' ').toUpperCase()`).
 *  This map turns those into the title-cased labels used in the UI. */
const HISTORY_ROLE_LABELS: Record<string, string> = {
  "FA STAFF": "FA Staff",
  "PST L4": "PST L4",
  "QM L4": "QM L4",
  "QM L3": "QM L3",
  "CS APPROVER": "CS Approver",
  CSHQ: "CS-HQ",
  RC: "RO",
  GD: "GD",
  FALCON: "Falcon",
};

export function normalizeRoleLabel(raw: string | null | undefined): string {
  const key = String(raw || "").toUpperCase().trim();
  return HISTORY_ROLE_LABELS[key] ?? (raw || "—");
}

export function formatRemarkDateTime(value: string | Date | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
  } catch {
    return d.toISOString();
  }
}

export interface ApprovalRemarksListProps {
  approvalHistory?: ApprovalHistoryEntry[];
  /** Rendered when no rows in the history carry remarks. Defaults to em-dash. */
  emptyLabel?: string;
}

/**
 * Combined approve/return remarks for a field fix, ordered latest first, each
 * tagged with the actor's role label, the action verb, and the action timestamp.
 *
 * Drives the "Descriptions and Remarks → Remarks" block on every read-only
 * approver detail page so the same data is rendered consistently.
 */
export function ApprovalRemarksList({
  approvalHistory = [],
  emptyLabel = "—",
}: ApprovalRemarksListProps) {
  const { t } = useTranslation();

  const rows = (Array.isArray(approvalHistory) ? approvalHistory : [])
    .filter((h) => String(h?.remarks ?? "").trim() !== "")
    .map((h) => ({
      key: String(h.id ?? `${h.acted_at ?? h.created_at ?? ""}-${h.role ?? ""}-${h.step ?? ""}`),
      role: normalizeRoleLabel(h.role),
      action: String(h.action || "approved").toLowerCase(),
      actedAt: h.acted_at ?? h.created_at ?? null,
      remark: String(h.remarks).trim(),
    }))
    .sort((a, b) => {
      const ta = a.actedAt ? new Date(a.actedAt).getTime() : 0;
      const tb = b.actedAt ? new Date(b.actedAt).getTime() : 0;
      return tb - ta;
    });

  if (rows.length === 0) {
    return <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{emptyLabel}</p>;
  }

  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const dateLabel = formatRemarkDateTime(r.actedAt);
        const actionLabel = t(`fieldFix.action_${r.action}`, {
          defaultValue: r.action,
        });
        return (
          <li key={r.key} className="border-l-2 border-slate-200 pl-3">
            <div className="flex flex-wrap items-baseline gap-x-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <span className="text-slate-700">{r.role}</span>
              <span aria-hidden="true">·</span>
              <span>{actionLabel}</span>
              {dateLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-normal normal-case text-slate-500">{dateLabel}</span>
                </>
              )}
            </div>
            <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {r.remark}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
