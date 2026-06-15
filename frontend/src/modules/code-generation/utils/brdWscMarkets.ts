import type { Country, WscMarketBucket } from "../../../lib/api";

/** §1.6 — fixed labels for UI (always show all six). */
export const BRD_WSC_MARKET_BUCKETS: readonly { code: string; name: string; sort_order: number }[] = [
    { code: "C10", name: "NAFTA", sort_order: 10 },
    { code: "C11", name: "New Zealand", sort_order: 11 },
    { code: "C12", name: "Malaysia", sort_order: 12 },
    { code: "C13", name: "Taiwan", sort_order: 13 },
    { code: "C14", name: "Turkey", sort_order: 14 },
    { code: "C00", name: "Others", sort_order: 100 },
] as const;

export const C00_BUCKET_CODE = "C00";

/** One stable country per bucket for COO / region mapping (matches typical BRD geography). */
const BRD_BUCKET_PRIMARY_COUNTRY_CODE: Record<string, string> = {
    C10: "US",
    C11: "NZ",
    C12: "MY",
    C13: "TW",
    C14: "TR",
    C00: "DE",
};

/**
 * Merge API rows with BRD names so the dropdown always lists all six markets.
 * If the API fails or returns nothing, `id` falls back to `code` (server accepts `wsc_bucket_codes`).
 */
export function mergeWscBucketsFromApi(api: WscMarketBucket[]): WscMarketBucket[] {
    const byCode = new Map(api.map((r) => [r.code, r]));
    return BRD_WSC_MARKET_BUCKETS.map((brd) => {
        const row = byCode.get(brd.code);
        return {
            id: row?.id ?? brd.code,
            code: brd.code,
            name: brd.name,
            sort_order: row?.sort_order ?? brd.sort_order,
        };
    });
}

/**
 * Representative country per selected bucket: primary ISO first, else first country in bucket by UUID when known.
 */
/**
 * Bucket codes (C10…C00) present on stored `wsc_codes` JSON.
 */
export function wscBucketCodesFromWscCodesJson(wscCodes: unknown): string[] {
    if (wscCodes == null) return [];
    let arr: unknown = wscCodes;
    if (typeof wscCodes === "string") {
        try {
            arr = JSON.parse(wscCodes);
        } catch {
            return [];
        }
    }
    if (!Array.isArray(arr)) return [];
    const codes = arr
        .map((w: { wsc_bucket_code?: string }) => w?.wsc_bucket_code)
        .filter((c: unknown): c is string => typeof c === "string" && c.length > 0);
    return [...new Set(codes)];
}

/**
 * C00 uses a representative country (DE) for COO APIs — show "Others" in UI instead of "Germany".
 */
export function formatCountryNamesForWscUi(
    countryIds: string[],
    countries: Country[],
    selectedBucketCodes: string[]
): string {
    const hasC00 = selectedBucketCodes.includes(C00_BUCKET_CODE);
    return countryIds
        .map((id) => {
            const c = countries.find((x) => x.id === id);
            if (!c) return "";
            if (hasC00 && String(c.code || "").toUpperCase() === "DE") {
                return "Others";
            }
            return c.name || "";
        })
        .filter(Boolean)
        .join(", ");
}

/** Table / saved `countries` text: prefer ids + bucket-aware labels; fall back to stored string. */
export function formatCountryColumnDisplay(
    recordCountries: string | null | undefined,
    countryIds: string[] | undefined,
    countries: Country[],
    wscCodes: unknown
): string {
    const bucketCodes = wscBucketCodesFromWscCodesJson(wscCodes);
    const ids = Array.isArray(countryIds) ? countryIds.filter(Boolean) : [];
    if (ids.length > 0) {
        const s = formatCountryNamesForWscUi(ids, countries, bucketCodes);
        return s || "—";
    }
    if (recordCountries != null && String(recordCountries).trim() !== "") {
        const raw = String(recordCountries).trim();
        // CSV imports may store pipe/comma separated ISO country codes (e.g. AU|ID|MY).
        // Resolve those into display names for the list.
        const tokens = raw
            .split(/[|,]/)
            .map((x) => x.trim())
            .filter(Boolean);
        const mapped = tokens.map((token) => {
            if (/^[A-Za-z]{2}$/.test(token)) {
                const hit = countries.find((c) => String(c.code || "").toUpperCase() === token.toUpperCase());
                return hit?.name || token.toUpperCase();
            }
            return token;
        });
        let s = mapped.join(", ");
        if (bucketCodes.includes(C00_BUCKET_CODE)) {
            s = s.replace(/\bGermany\b/gi, "Others");
        }
        return s;
    }
    return "—";
}

export function representativeCountryIdsForBucketCodes(
    bucketCodes: string[],
    countries: Country[],
    bucketsMerged: WscMarketBucket[]
): string[] {
    const out: string[] = [];
    for (const code of bucketCodes) {
        const primary = BRD_BUCKET_PRIMARY_COUNTRY_CODE[code];
        if (primary) {
            const hit = countries.find((c) => c.code === primary);
            if (hit) {
                out.push(hit.id);
                continue;
            }
        }
        const bucket = bucketsMerged.find((b) => b.code === code);
        if (bucket && bucket.id.length > 4) {
            const inBucket = countries
                .filter((c) => c.wsc_market_bucket_id === bucket.id)
                .sort((a, b) => a.code.localeCompare(b.code));
            if (inBucket[0]) out.push(inBucket[0].id);
        }
    }
    return [...new Set(out)];
}

/** WSC row shape stored on master CFT / field fix. */
export type WscCodeForDisplay = {
    region_id?: string;
    region_code?: string;
    region_name?: string;
    wsc_code?: string;
    wsc_bucket_code?: string;
    wsc_market_bucket_id?: string;
    subtext?: string;
};

export type VinRowForWscDisplay = {
    country_id?: string | null;
    region_id?: string | null;
    country?: string | null;
    country_code?: string | null;
};

export {
    enrichWscCodesForDisplay,
    matchCountryFromUpload,
    isLegacyOthersWsc,
    pickOthersWscFromList,
    resolveWscForVinSync,
    collectOthersCountryIdsFromVins,
} from "./wscDisplayEnrichment";
