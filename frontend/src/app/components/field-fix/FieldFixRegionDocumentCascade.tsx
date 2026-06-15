import type { RegionReleaseEntry } from "../../../lib/api";
import { cn } from "../ui/utils";

function formatStepDate(d: string | null | undefined): string {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

export interface FieldFixRegionDocumentCascadeProps {
  releases: RegionReleaseEntry[];
  /** When set (e.g. RO header region), that row is visually emphasized. */
  highlightRegionId?: string | null;
  className?: string;
}

/**
 * Per-region document pipeline: CS-HQ generated docs → CS Approver handoff → RO release.
 * Reuses the same timestamps as `field_fix_region_releases`.
 */
export function FieldFixRegionDocumentCascade({
  releases,
  highlightRegionId,
  className,
}: FieldFixRegionDocumentCascadeProps) {
  if (!releases.length) return null;

  return (
    <div
      className={cn(
        "min-w-0 max-w-full rounded-[12px] border border-[#E6EAF0] bg-white px-3 py-3 text-[12px] text-[#475467]",
        className,
      )}
    >
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#344054]">Region document cascade</p>
      <div className="min-w-0 max-w-full overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#EEF2F6] text-[10px] font-semibold uppercase text-[#667085]">
              <th className="py-2 pr-2 font-medium">Region</th>
              <th className="py-2 px-1 font-medium">CS docs</th>
              <th className="py-2 px-1 font-medium">To CS appr.</th>
              <th className="py-2 px-1 font-medium">CS appr.</th>
              <th className="py-2 px-1 font-medium">Released RO</th>
              <th className="py-2 pl-1 font-medium">Released GD</th>
            </tr>
          </thead>
          <tbody>
            {releases.map((r) => {
              const label = r.region_name || r.region_code || r.region_id.slice(0, 8);
              const sub = r.region_code && r.region_name !== r.region_code ? r.region_code : null;
              const scope = highlightRegionId?.trim();
              const hi =
                !!scope &&
                (String(r.region_id) === scope ||
                  String(r.region_name ?? "")
                    .trim()
                    .toLowerCase() === scope.toLowerCase());
              return (
                <tr
                  key={r.id}
                  className={cn(
                    "border-b border-[#F2F4F7] last:border-0",
                    hi && "bg-red-50/60",
                  )}
                >
                  <td className="py-2 pr-2 align-top font-medium text-[#101828]">
                    {label}
                    {sub ? <span className="block text-[10px] font-normal text-[#667085]">{sub}</span> : null}
                  </td>
                  <td className="py-2 px-1 align-top text-[#475467]">{formatStepDate(r.documents_generated_at)}</td>
                  <td className="py-2 px-1 align-top text-[#475467]">{formatStepDate(r.released_to_cs_approver_at)}</td>
                  <td className="py-2 px-1 align-top text-[#475467]">{formatStepDate(r.cs_approver_approved_at)}</td>
                  <td className="py-2 px-1 align-top text-[#475467]">{formatStepDate(r.released_to_rc_at)}</td>
                  <td className="py-2 pl-1 align-top text-[#475467]">{formatStepDate(r.released_to_gd_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
