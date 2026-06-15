import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Mirrors frontend groupPartsIntoKitGroups dedupe (keep in sync with groupPartsIntoKitGroups.ts).
 */
function kitGroupKey(kit) {
  return [
    String(kit.part_number || '')
      .trim()
      .toUpperCase(),
    String(kit.order_type || 'FOC').trim(),
    String(kit.source_of_supply || '').trim(),
  ].join('|');
}

function childPartKey(part) {
  return String(part.part_number || '')
    .trim()
    .toUpperCase();
}

function dedupeKitGroups(groups) {
  const byKey = new Map();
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

function groupPartsIntoKitGroups(parts) {
  const sorted = [...parts].sort((a, b) => {
    const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
    const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
    return ta - tb;
  });
  const groups = [];
  let current = null;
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

describe('groupPartsIntoKitGroups dedupe', () => {
  it('collapses four duplicate kit rows to two unique kits', () => {
    const parts = [
      {
        part_number: 'HDT027A01EX',
        order_type: 'FOC',
        source_of_supply: 'Local',
        is_alternative: false,
        created_at: '2026-01-01T00:00:00Z',
      },
      {
        part_number: 'HDT026A02EX',
        order_type: 'FOC',
        source_of_supply: 'Local',
        is_alternative: false,
        created_at: '2026-01-01T00:00:01Z',
      },
      {
        part_number: 'HDT027A01EX',
        order_type: 'FOC',
        source_of_supply: 'Local',
        is_alternative: false,
        created_at: '2026-01-02T00:00:00Z',
      },
      {
        part_number: 'HDT026A02EX',
        order_type: 'FOC',
        source_of_supply: 'Local',
        is_alternative: false,
        created_at: '2026-01-02T00:00:01Z',
      },
    ];

    const groups = groupPartsIntoKitGroups(parts);
    assert.equal(groups.length, 2);
    assert.deepEqual(
      groups.map((g) => g.kit.part_number),
      ['HDT027A01EX', 'HDT026A02EX']
    );
  });
});
