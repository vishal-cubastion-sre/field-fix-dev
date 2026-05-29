import pool from '../config/database.js';

const SIMPLE_EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

/**
 * @param {string|string[]|null|undefined} raw
 * @param {number} [max]
 * @returns {string[]} normalized lowercase emails
 */
export function parseExternalEmailList(raw, max = 100) {
  const pieces = [];
  if (Array.isArray(raw)) {
    for (const x of raw) {
      if (x == null) continue;
      pieces.push(...String(x).split(/[,;\n\r\t]+/));
    }
  } else if (raw != null && String(raw).trim()) {
    pieces.push(...String(raw).split(/[,;\n\r\t]+/));
  }
  const out = [];
  const seen = new Set();
  for (const p of pieces) {
    const e = String(p || '').trim().toLowerCase();
    if (!e || e.length > 254 || !SIMPLE_EMAIL.test(e)) continue;
    if (seen.has(e)) continue;
    seen.add(e);
    out.push(e);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * @param {string[]} normalizedEmails
 * @returns {Promise<Map<string, { id: any; email: string; name: string|null; language: string|null; countries: string[] }>>}
 */
export async function findUsersByNormalizedEmails(normalizedEmails) {
  const map = new Map();
  if (!Array.isArray(normalizedEmails) || normalizedEmails.length === 0) return map;
  const res = await pool.query(
    `SELECT u.id, u.email, u.name, u.language,
      COALESCE(
        (SELECT json_agg(TRIM(uc.country) ORDER BY uc.country) FROM user_countries uc WHERE uc.user_id = u.id),
        '[]'::json
      ) AS countries
     FROM users u
     WHERE lower(trim(u.email)) = ANY($1::text[])
       AND u.is_active = true`,
    [normalizedEmails]
  );
  for (const row of res.rows) {
    const key = String(row.email || '').trim().toLowerCase();
    if (key) {
      const countries = Array.isArray(row.countries) ? row.countries : [];
      map.set(key, {
        id: row.id,
        email: row.email,
        name: row.name,
        language: row.language,
        countries,
      });
    }
  }
  return map;
}
