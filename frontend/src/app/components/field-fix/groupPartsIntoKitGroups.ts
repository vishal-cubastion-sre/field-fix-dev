import type { FieldFixPart } from "../../../lib/api";

export type KitPartGroup = { kit: FieldFixPart; children: FieldFixPart[] };

/** Kit row (`is_alternative: false`) followed by child rows (`is_alternative: true`) per create/save order. */
export function groupPartsIntoKitGroups(parts: FieldFixPart[]): KitPartGroup[] {
  const sorted = [...parts].sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ta - tb;
  });
  const groups: KitPartGroup[] = [];
  let current: KitPartGroup | null = null;
  for (const p of sorted) {
    if (!p.is_alternative) {
      current = { kit: p, children: [] };
      groups.push(current);
    } else if (current) {
      current.children.push(p);
    } else {
      current = { kit: p, children: [] };
      groups.push(current);
    }
  }
  return groups;
}
