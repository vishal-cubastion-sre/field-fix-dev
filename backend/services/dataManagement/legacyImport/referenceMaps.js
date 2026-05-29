/*
 * referenceMaps.js — build in-memory lookups the pipeline reuses
 * across phases without re-hitting the DB on every row.
 *
 * Builds:
 *   - legacy aggregate id → new aggregate UUID
 *   - legacy sub-aggregate id → new sub_aggregates UUID
 *   - legacy smtype id ("1"/"2"/"24") → FFP 2.0 campaign_type label
 *   - legacy categories id → display name
 *   - legacy vehicle-model id → vehicle_models UUID
 *   - old user id → display name (for approval-history `acted_by`
 *     text only; no FK resolution)
 *   - country alias resolver (see countryAliasResolver.js)
 */

import { readSmallCsv } from './oracleCsv.js';
import CountryAliasResolver from './transforms/countryAliasResolver.js';
import { mapCampaignType } from './transforms/statusMapper.js';

function normalizeKey(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s ? s : null;
}

export class ReferenceMaps {
  constructor() {
    this.aggregateByLegacyId = new Map();
    this.subAggregateByLegacyId = new Map();
    this.smTypeByLegacyId = new Map(); // "1" -> "Service" etc.
    this.categoryByLegacyId = new Map(); // legacy id -> name
    this.vehicleModelByLegacyId = new Map(); // legacy MODEL_ID -> UUID
    this.userDisplayByLegacyId = new Map(); // legacy USER_ID -> display name
    this.regionByLegacyId = new Map(); // legacy RM_ID -> name (for metadata)
    this.regionCenterByLegacyId = new Map(); // legacy RCM_ID -> name
    this.legacyCountryByLegacyId = new Map(); // legacy COUNTRY_ID -> legacy_name
    this.gdAccessByCountry = new Map(); // legacy COUNTRY_ID -> [GD codes]
    this.countryAlias = new CountryAliasResolver();
    this.regionCenterToFFP2 = new Map();
    // GD_REGIONCENTER legacy name → FFP 2.0 regions.code (built from
    // hard mappings + country bridge below).
  }

  async load(client, csvFiles) {
    await this.countryAlias.load(client);

    // -- Aggregates --
    const aggsByName = new Map();
    const aggsRes = await client.query(
      `SELECT id, name FROM aggregates`
    );
    for (const row of aggsRes.rows) {
      aggsByName.set(String(row.name).trim().toUpperCase(), row.id);
    }
    if (csvFiles.GD_AGGREGATE) {
      const rows = await readSmallCsv(csvFiles.GD_AGGREGATE);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const id = aggsByName.get(String(r.AGGREGATE_NAME || '').trim().toUpperCase());
        if (id) this.aggregateByLegacyId.set(normalizeKey(r.AGGREGATE_ID), id);
      }
    }

    // -- Sub-aggregates --
    const subsByName = new Map();
    const subsRes = await client.query(
      `SELECT id, name FROM sub_aggregates`
    );
    for (const row of subsRes.rows) {
      subsByName.set(String(row.name).trim().toUpperCase(), row.id);
    }
    if (csvFiles.GD_SUBAGGREGATE) {
      const rows = await readSmallCsv(csvFiles.GD_SUBAGGREGATE);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const id = subsByName.get(String(r.SUBAGGREGATE_NAME || '').trim().toUpperCase());
        if (id) this.subAggregateByLegacyId.set(normalizeKey(r.SUBAGGREGATE_ID), id);
      }
    }

    // -- SM types --
    if (csvFiles.GD_SMTYPE) {
      const rows = await readSmallCsv(csvFiles.GD_SMTYPE);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const legacyId = normalizeKey(r.SMTYPE_ID);
        const mapped = mapCampaignType(legacyId);
        if (mapped) this.smTypeByLegacyId.set(legacyId, mapped);
      }
    }

    // -- Categories --
    if (csvFiles.GD_CATEGORIES) {
      const rows = await readSmallCsv(csvFiles.GD_CATEGORIES);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        this.categoryByLegacyId.set(normalizeKey(r.CATEGORY_ID), r.CATEGORY_NAME);
      }
    }

    // -- Vehicle models --
    const vmByName = new Map();
    const vmRes = await client.query(`SELECT id, name, model_code FROM vehicle_models`);
    for (const row of vmRes.rows) {
      if (row.name) vmByName.set(String(row.name).trim().toUpperCase(), row.id);
      if (row.model_code) vmByName.set(String(row.model_code).trim().toUpperCase(), row.id);
    }
    if (csvFiles.GD_MODEL) {
      const rows = await readSmallCsv(csvFiles.GD_MODEL);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const key = String(r.MODEL_NAME || '').trim().toUpperCase();
        const id = vmByName.get(key);
        if (id) this.vehicleModelByLegacyId.set(normalizeKey(r.MODEL_ID), id);
      }
    }

    // -- Users (display-name only; no inserts) --
    if (csvFiles.UM_USERS) {
      const rows = await readSmallCsv(csvFiles.UM_USERS);
      for (const r of rows) {
        const id = normalizeKey(r.USER_ID);
        if (!id) continue;
        const first = (r.FIRST_NAME || '').trim();
        const last = (r.LAST_NAME || '').trim();
        const email = (r.EMAIL || '').trim();
        const logon = (r.LOGON_ID || '').trim();
        let label = [first, last].filter(Boolean).join(' ').trim();
        if (!label) label = logon || email || `Legacy user ${id}`;
        this.userDisplayByLegacyId.set(id, label);
      }
    }

    // -- GD_REGION (for metadata only) --
    if (csvFiles.GD_REGION) {
      const rows = await readSmallCsv(csvFiles.GD_REGION);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        this.regionByLegacyId.set(normalizeKey(r.RM_ID), r.REGION_NAME);
      }
    }

    // -- GD_REGIONCENTER (for metadata + best-effort FFP 2.0 region mapping) --
    if (csvFiles.GD_REGIONCENTER) {
      const rows = await readSmallCsv(csvFiles.GD_REGIONCENTER);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const id = normalizeKey(r.RCM_ID);
        const name = (r.REGIONCENTER_NAME || '').trim();
        this.regionCenterByLegacyId.set(id, name);
      }
    }

    // -- GD_COUNTRIES (legacy COUNTRY_ID → legacy_name) --
    if (csvFiles.GD_COUNTRIES) {
      const rows = await readSmallCsv(csvFiles.GD_COUNTRIES);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const id = normalizeKey(r.COUNTRY_ID);
        const name = (r.COUNTRY_NAME || '').trim();
        if (id && name) this.legacyCountryByLegacyId.set(id, name);
      }
    }

    // -- GD_COUNTRY_MAPPING (GD codes per country) --
    if (csvFiles.GD_COUNTRY_MAPPING) {
      const rows = await readSmallCsv(csvFiles.GD_COUNTRY_MAPPING);
      for (const r of rows) {
        if (r.MARK_AS_DELETE === '1') continue;
        const countryId = normalizeKey(r.COUNTRY_ID);
        const gdAccess = r.GD_ACCESS;
        if (!countryId || !gdAccess) continue;
        // Some rows hold pipe- or comma-delimited GD codes.
        const codes = String(gdAccess)
          .split(/[|,;]/)
          .map((c) => c.trim())
          .filter(Boolean);
        if (codes.length) {
          const existing = this.gdAccessByCountry.get(countryId) || [];
          this.gdAccessByCountry.set(countryId, [...new Set([...existing, ...codes])]);
        }
      }
    }

    // Best-effort legacy region-center name → FFP 2.0 region code mapping
    // (taken from the migration plan's table 4.C).
    const RC_TO_FFP2 = {
      LATINA: 'AME',
      MEXICO: 'AME',
      MFTA: 'AME',
      'RC MEA': 'MEA',
      MENA: 'MEA',
      AFRICA: 'MEA',
      'CENTRAL AFRICA': 'MEA',
      'SOUTH AFRICA': 'MEA',
      'SOUTH ASIA': 'APAC',
      'SOUTH EAST ASIA': 'APAC',
      AUSTRALIA: 'APAC',
      OCEANIA: 'APAC',
      NEWZEALAND: 'APAC',
      INDONESIA: 'APAC',
      'INDONESIA-KTB': 'APAC',
      TAIWAN: 'APAC',
      EUROPE: 'EU',
      TURKEY: 'EU',
      'INDIA_NEW': 'APAC',
      HQ: null,
      TEST: null,
    };
    for (const [legacyId, name] of this.regionCenterByLegacyId.entries()) {
      const code = RC_TO_FFP2[name.toUpperCase()] ?? null;
      if (code) this.regionCenterToFFP2.set(legacyId, code);
    }
  }

  getUserDisplay(legacyUserId) {
    if (legacyUserId === undefined || legacyUserId === null) return null;
    return this.userDisplayByLegacyId.get(String(legacyUserId).trim()) || null;
  }

  getCountryIdFromLegacy(legacyCountryId, legacyCountryNameRaw = null) {
    if (legacyCountryNameRaw) {
      const direct = this.countryAlias.resolve(legacyCountryNameRaw);
      if (direct) return direct;
    }
    if (legacyCountryId !== undefined && legacyCountryId !== null) {
      const name = this.legacyCountryByLegacyId.get(String(legacyCountryId).trim());
      if (name) return this.countryAlias.resolve(name);
    }
    return null;
  }
}

export default ReferenceMaps;
