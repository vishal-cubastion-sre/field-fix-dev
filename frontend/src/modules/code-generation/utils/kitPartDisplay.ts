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

function safeParsePartsJson(partsJson: unknown): Record<string, unknown>[] {
    if (!partsJson) return [];
    if (Array.isArray(partsJson)) return partsJson as Record<string, unknown>[];
    if (typeof partsJson === "string") {
        try {
            const parsed = JSON.parse(partsJson);
            return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
        } catch {
            return [];
        }
    }
    return [];
}

function normPartNumber(pn: unknown): string {
    return String(pn ?? "").trim().toUpperCase();
}

function findMasterJsonPartByNumber(
    masterPartsJson: unknown,
    partNumber: string,
): Record<string, unknown> | null {
    const key = normPartNumber(partNumber);
    if (!key) return null;
    for (const entry of safeParsePartsJson(masterPartsJson)) {
        const candidates = [
            entry.kitPartNumber,
            entry.kit_part_number,
            entry.partNumber,
            entry.part_number,
        ];
        if (candidates.some((c) => normPartNumber(c) === key)) {
            return entry;
        }
        const children = Array.isArray(entry.childParts) ? entry.childParts : [];
        for (const child of children) {
            if (!child || typeof child !== "object") continue;
            const c = child as Record<string, unknown>;
            if (
                normPartNumber(c.partNumber) === key ||
                normPartNumber(c.part_number) === key
            ) {
                return c;
            }
        }
    }
    return null;
}

/** Display description for a persisted field_fix_parts row (API + client fallback). */
export function getFieldFixPartDisplayDescription(
    part: {
        part_number: string;
        description?: string | null;
        description_jap?: string | null;
    },
    options?: {
        materials?: MaterialDescriptionLike[];
        masterPartsJson?: unknown;
        masterKitPartNumber?: string | null;
        masterMaterialDescriptionId?: string | number | null;
    },
): string {
    const direct = sanitizeDisplayValue(part.description);
    if (direct) return direct;

    const materials = options?.materials;
    const masterPartsJson = options?.masterPartsJson;

    const jsonPart = findMasterJsonPartByNumber(masterPartsJson, part.part_number);
    if (jsonPart) {
        const fromJson = getKitPartDisplayDescription(jsonPart, materials);
        if (fromJson !== "—") return fromJson;
    }

    const masterKit = options?.masterKitPartNumber;
    if (masterKit && normPartNumber(masterKit) === normPartNumber(part.part_number)) {
        const fromKit = getKitPartDisplayDescription(
            {
                kitPartNumber: masterKit,
                materialDescriptionId: options?.masterMaterialDescriptionId ?? undefined,
            },
            materials,
        );
        if (fromKit !== "—") return fromKit;
    }

    return "—";
}

/** Fill empty kit/child text and material ids from master-parsed kit list (edit hydrate / preserveDbKits). */
export function mergeKitPartsDescriptionsFromMaster<
    T extends {
        kitPartNumber?: string;
        descriptionEN?: string;
        descriptionJAP?: string;
        materialDescriptionId?: string;
        childParts?: Array<{
            partNumber?: string;
            description?: string;
            materialDescriptionId?: string;
        }>;
    },
>(dbKits: T[], masterKits: T[]): T[] {
    const masterByKit = new Map(
        masterKits.map((k) => [String(k.kitPartNumber || "").trim().toUpperCase(), k]),
    );
    const pickMaterialId = (primary?: string, fallback?: string) => {
        const p = String(primary || "").trim();
        if (p) return p;
        const f = String(fallback || "").trim();
        return f || undefined;
    };
    return dbKits.map((kit) => {
        const master = masterByKit.get(String(kit.kitPartNumber || "").trim().toUpperCase());
        if (!master) return kit;
        const childParts = (kit.childParts || []).map((child) => {
            const mChild = (master.childParts || []).find(
                (c) =>
                    String(c.partNumber || "").trim().toUpperCase() ===
                    String(child.partNumber || "").trim().toUpperCase(),
            );
            const description =
                String(child.description || "").trim() ||
                String(mChild?.description || "").trim() ||
                "";
            const materialDescriptionId = pickMaterialId(
                child.materialDescriptionId,
                mChild?.materialDescriptionId,
            );
            return {
                ...child,
                description,
                ...(materialDescriptionId ? { materialDescriptionId } : {}),
            };
        });
        const materialDescriptionId = pickMaterialId(
            kit.materialDescriptionId,
            master.materialDescriptionId,
        );
        return {
            ...kit,
            descriptionEN:
                String(kit.descriptionEN || "").trim() ||
                String(master.descriptionEN || "").trim() ||
                "",
            descriptionJAP:
                String(kit.descriptionJAP || "").trim() ||
                String(master.descriptionJAP || "").trim() ||
                "",
            ...(materialDescriptionId ? { materialDescriptionId } : {}),
            childParts,
        };
    });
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
