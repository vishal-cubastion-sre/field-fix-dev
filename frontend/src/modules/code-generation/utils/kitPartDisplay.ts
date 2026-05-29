/** Normalize JSON from DB (camelCase + snake_case + material id aliases) for in-memory kit parts. */
export function normalizeKitPartFromStorage(part: Record<string, unknown>): Record<string, unknown> {
    const en = String(part.descriptionEN ?? part.description_en ?? "").trim();
    const ja = String(part.descriptionJAP ?? part.description_jap ?? "").trim();
    const mid = part.materialDescriptionId ?? part.material_description_id;
    return {
        ...part,
        descriptionEN: en,
        descriptionJAP: ja,
        ...(mid != null && String(mid).trim() !== ""
            ? { materialDescriptionId: String(mid) }
            : {}),
    };
}

function sanitizeDisplayValue(value: unknown): string {
    const trimmed = String(value ?? "").trim();
    // Some legacy rows persisted literal tokens instead of real nulls.
    if (!trimmed) return "";
    if (["undefined", "null", "nan"].includes(trimmed.toLowerCase())) return "";
    return trimmed;
}

/** Material row shape from /api/master-cft/material-descriptions */
export type MaterialDescriptionLike = {
    id: string;
    description_en?: string;
    description_ja?: string;
};

/**
 * Kit part JSON may use camelCase (UI save) or snake_case (imports / older rows).
 * If both are empty but materialDescriptionId is set, resolve from master list.
 */
export function getKitPartDisplayDescription(
    part: Record<string, unknown> | null | undefined,
    materials?: MaterialDescriptionLike[]
): string {
    if (!part) return "—";
    const direct = [
        part.descriptionEN,
        part.description_en,
        part.description,
        part.material_description,
    ].find((v) => v != null && String(v).trim() !== "");
    const trimmed = sanitizeDisplayValue(direct);
    if (trimmed) return trimmed;
    const mid = part.materialDescriptionId ?? (part as { material_description_id?: string }).material_description_id;
    if (mid != null && String(mid).trim() && materials?.length) {
        const m = materials.find((x) => String(x.id) === String(mid));
        const en = sanitizeDisplayValue(m?.description_en);
        if (en) return en;
    }
    return "—";
}

export function getKitPartDisplayJapanese(
    part: Record<string, unknown> | null | undefined,
    materials?: MaterialDescriptionLike[]
): string {
    if (!part) return "";
    const direct =
        (part.descriptionJAP as string | undefined) ??
        (part.description_jap as string | undefined) ??
        "";
    const trimmed = sanitizeDisplayValue(direct);
    if (trimmed) return trimmed;
    const mid = part.materialDescriptionId ?? (part as { material_description_id?: string }).material_description_id;
    if (mid != null && String(mid).trim() && materials?.length) {
        const m = materials.find((x) => String(x.id) === String(mid));
        const ja = sanitizeDisplayValue(m?.description_ja);
        if (ja) return ja;
    }
    return "";
}
