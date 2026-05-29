import type { WorkProcedure } from "./WorkProceduresTable";

/** API returns field_fix_procedures rows (snake_case); map to UI WorkProcedure */
export function mapApiProceduresToWork(raw: unknown[] | undefined): WorkProcedure[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return raw.map((p: any, idx: number) => ({
    id: String(p.id ?? `step-${p.step_number ?? idx + 1}`),
    description: (p.description ?? "").toString(),
    laborTime: Number(p.labor_time ?? p.laborTime) || 0,
    partNumber: (p.part_number ?? p.partNumber ?? "") || undefined,
  }));
}
