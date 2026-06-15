/**
 * WSC subtext for Create Field Fix / Code Generation UI.
 * Keep in sync with frontend/src/modules/code-generation/utils/wscDisplayEnrichment.ts
 */
import {
  isLegacyOthersWsc,
  pickOthersWscFromList,
  resolveWscForVinSync,
  matchCountryFromRows,
} from '../services/wscResolutionService.js';

export { isLegacyOthersWsc, pickOthersWscFromList, resolveWscForVinSync };

export const C00_BUCKET_CODE = 'C00';

const BRD_BUCKET_NAMES = {
  C10: 'NAFTA',
  C11: 'New Zealand',
  C12: 'Malaysia',
  C13: 'Taiwan',
  C14: 'Turkey',
  C00: 'Others',
};

/**
 * @param {Array<{ id: string, code?: string|null, name?: string|null, region_id?: string|null }>} countries
 * @param {{ countryName?: string|null, countryCode?: string|null, country?: string|null }} upload
 */
export function matchCountryFromUpload(countries, upload) {
  return matchCountryFromRows(countries, {
    countryName: upload?.countryName ?? upload?.country,
    countryCode: upload?.countryCode,
    country: upload?.countryName ?? upload?.country,
  });
}

/**
 * @param {string[]} countryIds
 * @param {Array<{ id: string, code?: string|null, name?: string|null }>} countries
 * @param {string[]} bucketCodes
 */
export function formatCountryNamesForWscUi(countryIds, countries, bucketCodes) {
  const hasC00 = bucketCodes.includes(C00_BUCKET_CODE);
  return countryIds
    .map((id) => {
      const c = countries.find((x) => x.id === id);
      if (!c) return '';
      if (hasC00 && String(c.code || '').toUpperCase() === 'DE') {
        return 'Others';
      }
      return c.name || '';
    })
    .filter(Boolean)
    .join(', ');
}

/**
 * @param {unknown} wscCodes
 */
export function wscBucketCodesFromWscCodesJson(wscCodes) {
  if (wscCodes == null) return [];
  let arr = wscCodes;
  if (typeof wscCodes === 'string') {
    try {
      arr = JSON.parse(wscCodes);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const codes = arr
    .map((w) => w?.wsc_bucket_code)
    .filter((c) => typeof c === 'string' && c.length > 0);
  return [...new Set(codes)];
}

function findBucket(displayWscBuckets, w) {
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

function isOthersWscRow(w) {
  if (w?.wsc_bucket_code === C00_BUCKET_CODE) return true;
  return isLegacyOthersWsc(w?.wsc_code);
}

/**
 * @param {Array<{ country_id?: string|null, region_id?: string|null, country?: string|null, country_code?: string|null }>} vinRows
 * @param {Array<{ wsc_code?: string, region_id?: string }>} wscCodes
 * @param {Array<{ id: string, code?: string|null, name?: string|null, region_id?: string|null }>} countries
 */
export function collectOthersCountryIdsFromVins(vinRows, wscCodes, countries) {
  const othersWsc = pickOthersWscFromList(wscCodes);
  if (!othersWsc) return [];

  const ids = new Set();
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

    const res = resolveWscForVinSync(
      { countryId, countryRegionId },
      wscCodes
    );
    if (res.resolved_wsc_code === othersWsc) {
      if (countryId) ids.add(countryId);
    }
  }
  return [...ids];
}

/**
 * @param {object} w
 * @param {object} ctx
 * @param {Array<{ wsc_code?: string, wsc_bucket_code?: string, region_id?: string }>} ctx.allWscCodes
 * @param {string[]} ctx.bucketCodesFromRecord
 * @param {Array<{ id: string, code?: string|null, name?: string|null, region_id?: string|null }>} ctx.countries
 * @param {Array<{ code: string, name: string, id?: string }>} ctx.displayWscBuckets
 * @param {Array<{ country_id?: string|null, region_id?: string|null, country?: string|null }>} ctx.vinRows
 * @param {{ country_ids?: string[]|null }} ctx.master
 */
function subtextForWscRow(w, ctx) {
  const bucket = findBucket(ctx.displayWscBuckets, w);
  const bucketLabel = bucket ? `${bucket.code} — ${bucket.name}` : '';

  if (bucket && bucket.code !== C00_BUCKET_CODE && !isLegacyOthersWsc(w?.wsc_code)) {
    return bucketLabel;
  }

  if (isOthersWscRow(w)) {
    if (!ctx.vinRows?.length) {
      return bucketLabel || `${C00_BUCKET_CODE} — ${BRD_BUCKET_NAMES.C00}`;
    }
    const othersIds = collectOthersCountryIdsFromVins(
      ctx.vinRows,
      ctx.allWscCodes,
      ctx.countries
    );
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
          c.region_id === w.region_id && ctx.master.country_ids.includes(c.id)
      )
      .map((c) => c.id);
    const mapped = formatCountryNamesForWscUi(
      regionCountryIds,
      ctx.countries,
      ctx.bucketCodesFromRecord
    );
    if (mapped) return mapped;
  }

  return w?.region_name || '';
}

/**
 * @param {Array<object>} wscCodesArr
 * @param {{ country_ids?: string[]|null, wsc_codes?: unknown }} master
 * @param {{ countries: Array<object>, displayWscBuckets: Array<object>, vinRows?: Array<object> }} options
 */
export function enrichWscCodesForDisplay(wscCodesArr, master, options) {
  const codes = Array.isArray(wscCodesArr) ? wscCodesArr : [];
  const countries = Array.isArray(options?.countries) ? options.countries : [];
  const displayWscBuckets = Array.isArray(options?.displayWscBuckets)
    ? options.displayWscBuckets
    : [];
  const vinRows = Array.isArray(options?.vinRows) ? options.vinRows : [];
  const bucketCodesFromRecord = wscBucketCodesFromWscCodesJson(
    master?.wsc_codes ?? codes
  );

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
