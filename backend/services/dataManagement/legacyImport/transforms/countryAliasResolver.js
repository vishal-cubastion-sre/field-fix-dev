/*
 * countryAliasResolver.js — resolve FFP 1.0 country names into FFP 2.0
 * countries.id UUIDs.
 *
 * The dump's COUNTRY_E column holds free-form country names ("IVORY
 * COAST", "U.A.E", "BRUNEI DARUSSALAM") that do not always match the
 * canonical FFP 2.0 `countries.name`. We use three levels of resolution:
 *
 *   1. Direct upper-case lookup on `legacy_country_alias.legacy_name`
 *      → preferred (admin-curated).
 *   2. Fallback: case-insensitive lookup on `countries.name`.
 *   3. Fallback: ISO-2 code match if the legacy text happens to be a
 *      2-letter code.
 *
 * A resolution that lands on the alias table but with `country_id=NULL`
 * is treated as a deliberate skip (e.g. "EUROPE", "NEPAL" until the
 * business manually links it).
 */

export class CountryAliasResolver {
  constructor() {
    this.aliasByName = new Map(); // legacy_name (UPPER) -> { country_id, country_code }
    this.countryByName = new Map(); // countries.name (UPPER) -> country_id
    this.countryByCode = new Map(); // countries.code (UPPER) -> country_id
    this.allMisses = new Set();
  }

  async load(client) {
    const cRes = await client.query(`SELECT id, code, name FROM countries`);
    for (const row of cRes.rows) {
      this.countryByName.set(String(row.name).trim().toUpperCase(), row.id);
      if (row.code) {
        this.countryByCode.set(String(row.code).trim().toUpperCase(), row.id);
      }
    }

    // Pre-seeded country aliases. Where `country_id` is null but
    // `country_code` is set, resolve through `countries.code` so an
    // operator who later seeds the country gets correct resolution
    // without re-editing the alias.
    const aRes = await client.query(
      `SELECT legacy_name, country_id, country_code FROM legacy_country_alias`
    );
    for (const row of aRes.rows) {
      const key = String(row.legacy_name).trim().toUpperCase();
      let resolvedId = row.country_id || null;
      if (!resolvedId && row.country_code) {
        resolvedId = this.countryByCode.get(String(row.country_code).trim().toUpperCase()) || null;
      }
      this.aliasByName.set(key, {
        country_id: resolvedId,
        country_code: row.country_code || null,
      });
    }
  }

  resolve(legacyName) {
    if (legacyName === undefined || legacyName === null) return null;
    const key = String(legacyName).trim().toUpperCase();
    if (!key || key === 'NULL') return null;

    if (this.aliasByName.has(key)) {
      const hit = this.aliasByName.get(key);
      return hit.country_id || null;
    }
    if (this.countryByName.has(key)) {
      return this.countryByName.get(key);
    }
    // 2-letter ISO fallback
    if (key.length === 2 && this.countryByCode.has(key)) {
      return this.countryByCode.get(key);
    }

    this.allMisses.add(key);
    return null;
  }

  getMisses() {
    return [...this.allMisses].sort();
  }
}

export default CountryAliasResolver;
