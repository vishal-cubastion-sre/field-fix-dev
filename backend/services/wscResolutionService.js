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
  const others = arr.filter((x) => x?.wsc_code && isLegacyOthersWsc(x.wsc_code));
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
 * @param {{ countryId?: string|null, countryRegionId?: string|null }} resolvedCountry
 * @param {Array<{ wsc_code?: string, region_id?: string }>} wscCodes
 * @returns {{ resolved_wsc_code: string|null, resolution_source: string, vin_region_id: string|null }}
 */
export function resolveWscForVinSync(resolvedCountry, wscCodes) {
  const codes = Array.isArray(wscCodes) ? wscCodes : [];
  const first = codes[0]?.wsc_code || null;
  const othersWsc = pickOthersWscFromList(codes);

  const countryId = resolvedCountry?.countryId ?? null;
  const countryRegionId = resolvedCountry?.countryRegionId ?? null;

  if (!countryId) {
    return {
      resolved_wsc_code: othersWsc || first,
      resolution_source: othersWsc ? 'fallback_c00' : first ? 'fallback_first' : 'unresolved',
      vin_region_id: null,
    };
  }

  const matched = countryRegionId ? pickWscForRegionId(codes, countryRegionId) : null;
  if (matched) {
    return {
      resolved_wsc_code: matched,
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

  if (code && !/^unknown$/i.test(code)) {
    const r = await queryFn(
      `SELECT c.id, c.region_id FROM countries c WHERE UPPER(TRIM(c.code)) = UPPER($1) LIMIT 1`,
      [code]
    );
    if (r.rows[0]) return { id: r.rows[0].id, region_id: r.rows[0].region_id };
  }

  if (name && !/^unknown$/i.test(name)) {
    const r = await queryFn(
      `SELECT c.id, c.region_id FROM countries c WHERE LOWER(TRIM(c.name)) = LOWER($1) LIMIT 1`,
      [name]
    );
    if (r.rows[0]) return { id: r.rows[0].id, region_id: r.rows[0].region_id };

    const r2 = await queryFn(
      `SELECT c.id, c.region_id FROM countries c WHERE LOWER(c.name) LIKE LOWER($1) LIMIT 1`,
      [`%${name}%`]
    );
    if (r2.rows[0]) return { id: r2.rows[0].id, region_id: r2.rows[0].region_id };
  }

  return null;
}

/**
 * In-memory match (caller loads `rows` once per request).
 * @param {Array<{ id: string, code?: string|null, name?: string|null, region_id?: string|null }>} rows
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
    if (hit) return { id: hit.id, region_id: hit.region_id };
  }
  if (name && !/^UNKNOWN$/i.test(name)) {
    const nl = name.toLowerCase();
    const hit = list.find((r) => r.name && String(r.name).trim().toLowerCase() === nl);
    if (hit) return { id: hit.id, region_id: hit.region_id };
    const hit2 = list.find((r) => r.name && String(r.name).toLowerCase().includes(nl));
    if (hit2) return { id: hit2.id, region_id: hit2.region_id };
  }
  return null;
}
