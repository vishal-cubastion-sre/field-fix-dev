import { query } from '../../config/database.js';

export async function hasSeedFlag(flagKey) {
  const res = await query(
    'SELECT 1 FROM app_seed_flags WHERE flag_key = $1 LIMIT 1',
    [flagKey]
  );
  return res.rows.length > 0;
}

export async function setSeedFlag(flagKey) {
  await query(
    `INSERT INTO app_seed_flags (flag_key) VALUES ($1)
     ON CONFLICT (flag_key) DO NOTHING`,
    [flagKey]
  );
}
