import type { FieldFixPart } from "../../../lib/api";

export type KitPartGroup = { kit: FieldFixPart; children: FieldFixPart[] };

function kitGroupKey(kit: FieldFixPart): string {
  return [
    String(kit.part_number || "")
      .trim()
      .toUpperCase(),
    String(kit.order_type || "FOC").trim(),
    String(kit.source_of_supply || "").trim(),
  ].join("|");
}

function childPartKey(part: FieldFixPart): string {
  return String(part.part_number || "")
    .trim()
    .toUpperCase();
}

/** Merge duplicate kit rows (same part number / order / source) from legacy double-insert saves. */
function dedupeKitGroups(groups: KitPartGroup[]): KitPartGroup[] {
  const byKey = new Map<string, KitPartGroup>();

  for (const g of groups) {
    const key = kitGroupKey(g.kit);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { kit: g.kit, children: [...g.children] });
      continue;
    }
    for (const child of g.children) {
      const ck = childPartKey(child);
      if (!existing.children.some((c) => childPartKey(c) === ck)) {
        existing.children.push(child);
      }
    }
  }

  return [...byKey.values()];
}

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
  return dedupeKitGroups(groups);
}
