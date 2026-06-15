/**
 * WSC subtext for Create Field Fix / Code Generation UI.
 * Keep in sync with backend/utils/wscDisplayEnrichment.js
 */
import type { Country, WscMarketBucket } from "../../../lib/api";
import {
    isLegacyOthersWsc,
    pickOthersWscFromList,
    resolveWscForVinSync,
    matchCountryFromRows,
} from "./wscResolution";

export { isLegacyOthersWsc, pickOthersWscFromList, resolveWscForVinSync };

export const C00_BUCKET_CODE = "C00";

function formatCountryNamesForWscUi(
    countryIds: string[],
    countries: Country[],
    bucketCodes: string[]
): string {
    const hasC00 = bucketCodes.includes(C00_BUCKET_CODE);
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

function wscBucketCodesFromWscCodesJson(wscCodes: unknown): string[] {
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

const BRD_BUCKET_NAMES: Record<string, string> = {
    C10: "NAFTA",
    C11: "New Zealand",
    C12: "Malaysia",
    C13: "Taiwan",
    C14: "Turkey",
    C00: "Others",
};

export function matchCountryFromUpload(
    countries: Country[],
    upload: { countryName?: string | null; countryCode?: string | null; country?: string | null }
) {
    return matchCountryFromRows(countries, {
        countryName: upload?.countryName ?? upload?.country,
        countryCode: upload?.countryCode,
        country: upload?.countryName ?? upload?.country,
    });
}

function findBucket(displayWscBuckets: WscMarketBucket[], w: WscCodeForDisplay) {
    const buckets = Array.isArray(displayWscBuckets) ? displayWscBuckets : [];
    if (w?.wsc_bucket_code) {
        const hit = buckets.find((x) => x.code === w.wsc_bucket_code);
        if (hit) return hit;
    }
    if (w?.wsc_market_bucket_id) {
        const hit = buckets.find((x) => x.id === w.wsc_market_bucket_id);
        if (hit) return hit;
    }
    const code = w?.wsc_bucket_code;
    if (code && BRD_BUCKET_NAMES[code]) {
        return { code, name: BRD_BUCKET_NAMES[code] };
    }
    return null;
}

function isOthersWscRow(w: WscCodeForDisplay) {
    if (w?.wsc_bucket_code === C00_BUCKET_CODE) return true;
    return isLegacyOthersWsc(w?.wsc_code);
}

export function collectOthersCountryIdsFromVins(
    vinRows: VinRowForWscDisplay[],
    wscCodes: WscCodeForDisplay[],
    countries: Country[]
): string[] {
    const othersWsc = pickOthersWscFromList(wscCodes);
    if (!othersWsc) return [];

    const ids = new Set<string>();
    for (const row of vinRows || []) {
        let countryId = row?.country_id ?? null;
        let countryRegionId = row?.region_id ?? null;

        if (!countryId) {
            const matched = matchCountryFromUpload(countries, {
                countryName: row?.country,
                countryCode: row?.country_code,
            });
            if (matched) {
                countryId = matched.id;
                countryRegionId = matched.region_id;
            }
        } else if (!countryRegionId) {
            const c = countries.find((x) => x.id === countryId);
            countryRegionId = c?.region_id ?? null;
        }

        const res = resolveWscForVinSync({ countryId, countryRegionId }, wscCodes);
        if (res.resolved_wsc_code === othersWsc) {
            if (countryId) ids.add(countryId);
        }
    }
    return [...ids];
}

function subtextForWscRow(
    w: WscCodeForDisplay,
    ctx: {
        allWscCodes: WscCodeForDisplay[];
        bucketCodesFromRecord: string[];
        countries: Country[];
        displayWscBuckets: WscMarketBucket[];
        vinRows: VinRowForWscDisplay[];
        master: { country_ids?: string[] | null };
    }
) {
    const bucket = findBucket(ctx.displayWscBuckets, w);
    const bucketLabel = bucket ? `${bucket.code} — ${bucket.name}` : "";

    if (bucket && bucket.code !== C00_BUCKET_CODE && !isLegacyOthersWsc(w?.wsc_code)) {
        return bucketLabel;
    }

    if (isOthersWscRow(w)) {
        if (!ctx.vinRows?.length) {
            return bucketLabel || `${C00_BUCKET_CODE} — ${BRD_BUCKET_NAMES.C00}`;
        }
        const othersIds = collectOthersCountryIdsFromVins(ctx.vinRows, ctx.allWscCodes, ctx.countries);
        if (othersIds.length > 0) {
            const names = formatCountryNamesForWscUi(
                othersIds,
                ctx.countries,
                ctx.bucketCodesFromRecord
            );
            if (names) return names;
        }
        return bucketLabel || `${C00_BUCKET_CODE} — ${BRD_BUCKET_NAMES.C00}`;
    }

    if (bucketLabel) return bucketLabel;

    if (w?.region_id && ctx.master?.country_ids && Array.isArray(ctx.master.country_ids)) {
        const regionCountryIds = ctx.countries
            .filter(
                (c) =>
                    c.region_id === w.region_id && ctx.master.country_ids!.includes(c.id)
            )
            .map((c) => c.id);
        const mapped = formatCountryNamesForWscUi(
            regionCountryIds,
            ctx.countries,
            ctx.bucketCodesFromRecord
        );
        if (mapped) return mapped;
    }

    return w?.region_name || "";
}

export function enrichWscCodesForDisplay(
    wscCodesArr: WscCodeForDisplay[],
    master: { country_ids?: string[] | null; wsc_codes?: unknown },
    options: {
        countries: Country[];
        displayWscBuckets: WscMarketBucket[];
        vinRows?: VinRowForWscDisplay[];
    }
): WscCodeForDisplay[] {
    const codes = Array.isArray(wscCodesArr) ? wscCodesArr : [];
    const countries = Array.isArray(options?.countries) ? options.countries : [];
    const displayWscBuckets = Array.isArray(options?.displayWscBuckets) ? options.displayWscBuckets : [];
    const vinRows = Array.isArray(options?.vinRows) ? options.vinRows : [];
    const bucketCodesFromRecord = wscBucketCodesFromWscCodesJson(master?.wsc_codes ?? codes);

    const ctx = {
        allWscCodes: codes,
        bucketCodesFromRecord,
        countries,
        displayWscBuckets,
        vinRows,
        master: master || {},
    };

    return codes.map((w) => ({
        ...w,
        subtext: subtextForWscRow(w, ctx),
    }));
}
