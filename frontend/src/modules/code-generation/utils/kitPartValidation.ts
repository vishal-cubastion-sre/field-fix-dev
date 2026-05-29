/** Minimal shape for validating kit parts from Code Generation forms. */
export type KitPartForValidation = {
  kitPartNumber?: string;
  materialDescriptionId?: string;
  descriptionEN?: string;
  descriptionJAP?: string;
  sourceOfSupply?: string;
  childParts?: Array<{
    partNumber?: string;
    description?: string;
    quantity?: number;
  }>;
};

/** True if missing or a dash placeholder (e.g. ----------). */
export function isPlaceholderKitPartNumber(raw: string | undefined | null): boolean {
  const s = String(raw ?? "").trim();
  if (!s) return true;
  if (/^-+$/.test(s)) return true;
  return false;
}

export function validateKitPartForSave(part: KitPartForValidation): { ok: boolean; message?: string } {
  if (isPlaceholderKitPartNumber(part.kitPartNumber)) {
    return { ok: false, message: "Generate a kit part number before continuing." };
  }
  if (!String(part.materialDescriptionId ?? "").trim()) {
    return { ok: false, message: "Select a kit part description (material)." };
  }
  if (!String(part.sourceOfSupply ?? "").trim()) {
    return { ok: false, message: "Select a source of supply." };
  }
  const children = part.childParts ?? [];
  if (children.length === 0) {
    return {
      ok: false,
      message: "Add at least one child part with part number, quantity, and description.",
    };
  }
  for (const cp of children) {
    if (!String(cp.partNumber ?? "").trim() || !String(cp.description ?? "").trim()) {
      return { ok: false, message: "Each child part needs a part number and description." };
    }
    if ((cp.quantity ?? 0) < 1) {
      return { ok: false, message: "Each child part needs a quantity of at least 1." };
    }
  }
  return { ok: true };
}
