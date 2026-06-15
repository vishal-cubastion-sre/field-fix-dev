/**
 * Resolve which WSC code applies to a VIN row given upload country and the field fix's selected WSC list.
 * "Others" bucket: BRD C00### (e.g. C00751), legacy SC00/RC00/FC00 slots, or hyphenated C00- patterns.
 * Do not use substring "C00" — that would match C10001 (C10 bucket).
 */

export function isLegacyOthersWsc(wscCode) {
  if (!wscCode || typeof wscCode !== 'string') return false;
  const w = wscCode.trim().toUpperCase();
  if (/^C00/.test(w)) return true;
  return /^[A-Z]{2}00(-|$)/.test(w);
}

export function pickOthersWscFromList(wscCodes) {
  const arr = Array.isArray(wscCodes) ? wscCodes : [];
  const others = arr.filter(
    (x) =>
      x?.wsc_code &&
      (isLegacyOthersWsc(x.wsc_code) || String(x.wsc_bucket_code || '').trim() === 'C00')
  );
  if (others.length === 0) return null;
  return [...others].map((x) => x.wsc_code).sort()[0];
}

export function pickWscForRegionId(wscCodes, regionId) {
  if (regionId == null || regionId === '') return null;
  const s = String(regionId);
  const arr = Array.isArray(wscCodes) ? wscCodes : [];
  const hit = arr.find((w) => w && String(w.region_id) === s && w.wsc_code);
  return hit?.wsc_code || null;
}

/**
 * Match WSC row by market bucket (preferred over region when multiple WSCs share a region).
 * @param {Array<{ wsc_code?: string, wsc_market_bucket_id?: string, wsc_bucket_code?: string }>} wscCodes
 * @param {{ bucketId?: string|null, bucketCode?: string|null }} bucket
 */
export function pickWscForMarketBucket(wscCodes, bucket = {}) {
  const arr = Array.isArray(wscCodes) ? wscCodes : [];
  const bucketId = bucket.bucketId != null && bucket.bucketId !== '' ? String(bucket.bucketId) : null;
  const bucketCode =
    bucket.bucketCode != null && String(bucket.bucketCode).trim() !== ''
      ? String(bucket.bucketCode).trim().toUpperCase()
      : null;

  if (bucketId) {
    const hit = arr.find(
      (w) => w?.wsc_code && w.wsc_market_bucket_id && String(w.wsc_market_bucket_id) === bucketId
    );
    if (hit?.wsc_code) return hit.wsc_code;
  }

  if (bucketCode) {
    const hit = arr.find(
      (w) =>
        w?.wsc_code &&
        w.wsc_bucket_code &&
        String(w.wsc_bucket_code).trim().toUpperCase() === bucketCode
    );
    if (hit?.wsc_code) return hit.wsc_code;
  }

  return null;
}

/**
 * @param {{
 *   countryId?: string|null,
 *   countryRegionId?: string|null,
 *   countryMarketBucketId?: string|null,
 *   countryMarketBucketCode?: string|null,
 * }} resolvedCountry
 * @param {Array<{ wsc_code?: string, region_id?: string, wsc_market_bucket_id?: string, wsc_bucket_code?: string }>} wscCodes
 * @returns {{ resolved_wsc_code: string|null, resolution_source: string, vin_region_id: string|null }}
 */
export function resolveWscForVinSync(resolvedCountry, wscCodes) {
  const codes = Array.isArray(wscCodes) ? wscCodes : [];
  const first = codes[0]?.wsc_code || null;
  const othersWsc = pickOthersWscFromList(codes);

  const countryId = resolvedCountry?.countryId ?? null;
  const countryRegionId = resolvedCountry?.countryRegionId ?? null;
  const countryMarketBucketId = resolvedCountry?.countryMarketBucketId ?? null;
  const countryMarketBucketCode = resolvedCountry?.countryMarketBucketCode ?? null;

  if (!countryId) {
    return {
      resolved_wsc_code: othersWsc || first,
      resolution_source: othersWsc ? 'fallback_c00' : first ? 'fallback_first' : 'unresolved',
      vin_region_id: null,
    };
  }

  const bucketMatched = pickWscForMarketBucket(codes, {
    bucketId: countryMarketBucketId,
    bucketCode: countryMarketBucketCode,
  });
  if (bucketMatched) {
    return {
      resolved_wsc_code: bucketMatched,
      resolution_source: 'upload_country_bucket',
      vin_region_id: countryRegionId,
    };
  }

  const regionMatched = countryRegionId ? pickWscForRegionId(codes, countryRegionId) : null;
  if (regionMatched) {
    return {
      resolved_wsc_code: regionMatched,
      resolution_source: 'upload_country',
      vin_region_id: countryRegionId,
    };
  }

  return {
    resolved_wsc_code: othersWsc || first,
    resolution_source: othersWsc ? 'fallback_c00' : first ? 'fallback_first' : 'unresolved',
    vin_region_id: countryRegionId,
  };
}

/**
 * @param {import('../config/database.js').query} queryFn
 * @param {{ countryCode?: string|null, countryName?: string|null }} upload
 */
export async function lookupCountryByUpload(queryFn, upload) {
  let code = upload?.countryCode != null ? String(upload.countryCode).trim() : '';
  if (/^uk$/i.test(code)) code = 'GB';
  let name = upload?.countryName != null ? String(upload.countryName).trim() : '';
  if (/^united kingdom$/i.test(name) || /^u\.?k\.?$/i.test(name)) {
    name = 'United Kingdom';
  }

  const countrySelect = `
    SELECT c.id, c.region_id, c.wsc_market_bucket_id, wb.code AS wsc_market_bucket_code
    FROM countries c
    LEFT JOIN wsc_market_buckets wb ON wb.id = c.wsc_market_bucket_id
  `;

  if (code && !/^unknown$/i.test(code)) {
    const r = await queryFn(`${countrySelect} WHERE UPPER(TRIM(c.code)) = UPPER($1) LIMIT 1`, [code]);
    if (r.rows[0]) return mapCountryLookupRow(r.rows[0]);
  }

  if (name && !/^unknown$/i.test(name)) {
    const r = await queryFn(`${countrySelect} WHERE LOWER(TRIM(c.name)) = LOWER($1) LIMIT 1`, [name]);
    if (r.rows[0]) return mapCountryLookupRow(r.rows[0]);

    const r2 = await queryFn(`${countrySelect} WHERE LOWER(c.name) LIKE LOWER($1) LIMIT 1`, [`%${name}%`]);
    if (r2.rows[0]) return mapCountryLookupRow(r2.rows[0]);
  }

  return null;
}

function mapCountryLookupRow(row) {
  return {
    id: row.id,
    region_id: row.region_id,
    wsc_market_bucket_id: row.wsc_market_bucket_id ?? null,
    wsc_market_bucket_code: row.wsc_market_bucket_code ?? null,
  };
}

/**
 * In-memory match (caller loads `rows` once per request).
 * @param {Array<{ id: string, code?: string|null, name?: string|null, region_id?: string|null, wsc_market_bucket_id?: string|null, wsc_market_bucket_code?: string|null }>} rows
 */
export function matchCountryFromRows(rows, upload) {
  const list = Array.isArray(rows) ? rows : [];
  let code = upload?.countryCode != null ? String(upload.countryCode).trim().toUpperCase() : '';
  if (code === 'UK') code = 'GB';
  const rawName = upload?.countryName ?? upload?.country;
  let name = rawName != null ? String(rawName).trim() : '';
  if (/^united kingdom$/i.test(name) || /^u\.?k\.?$/i.test(name)) {
    name = 'United Kingdom';
  }

  if (code && !/^UNKNOWN$/i.test(code)) {
    const hit = list.find((r) => r.code && String(r.code).trim().toUpperCase() === code);
    if (hit) return mapCountryLookupRow(hit);
  }
  if (name && !/^UNKNOWN$/i.test(name)) {
    const nl = name.toLowerCase();
    const hit = list.find((r) => r.name && String(r.name).trim().toLowerCase() === nl);
    if (hit) return mapCountryLookupRow(hit);
    const hit2 = list.find((r) => r.name && String(r.name).toLowerCase().includes(nl));
    if (hit2) return mapCountryLookupRow(hit2);
  }
  return null;
}
