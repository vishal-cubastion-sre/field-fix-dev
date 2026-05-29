import '../load-env.js';
import pool from '../config/database.js';

async function row(label, sql, params = []) {
  const r = await pool.query(sql, params);
  console.log(`${label}: ${JSON.stringify(r.rows[0] || null)}`);
}

console.log('--- 1. Pre-state: counts in both tables ---');
await row(
  'gd_aggregate active',
  `SELECT COUNT(*)::int AS n FROM gd_aggregate WHERE is_active = TRUE`
);
await row(
  'aggregates synced (linked + active)',
  `SELECT COUNT(*)::int AS n FROM aggregates WHERE is_active = TRUE AND master_aggregate_id IS NOT NULL`
);

console.log('\n--- 2. Insert a new Master Model aggregate ---');
const ins = await pool.query(
  `INSERT INTO gd_aggregate (aggregate_code, aggregate_name, is_active, created_by, updated_by)
   VALUES ('SMOKE_TEST_AGG', 'Smoke Test Aggregate', TRUE, 1, 1)
   RETURNING aggregate_id`
);
const newId = ins.rows[0].aggregate_id;
console.log(`inserted gd_aggregate.aggregate_id = ${newId}`);

await row(
  'synced into aggregates?',
  `SELECT id::text, name, code, is_active, master_aggregate_id::text
     FROM aggregates WHERE master_aggregate_id = $1`,
  [newId]
);

console.log('\n--- 3. Rename it in Master Model ---');
await pool.query(
  `UPDATE gd_aggregate SET aggregate_name = 'Smoke Renamed' WHERE aggregate_id = $1`,
  [newId]
);
await row(
  'aggregates after rename',
  `SELECT name FROM aggregates WHERE master_aggregate_id = $1`,
  [newId]
);

console.log('\n--- 4. Deactivate it in Master Model ---');
await pool.query(
  `UPDATE gd_aggregate SET is_active = FALSE WHERE aggregate_id = $1`,
  [newId]
);
await row(
  'aggregates after deactivate',
  `SELECT is_active FROM aggregates WHERE master_aggregate_id = $1`,
  [newId]
);

console.log('\n--- 5. Confirm dropdown filters it out ---');
await row(
  'getAggregates() would return it?',
  `SELECT EXISTS (
     SELECT 1 FROM aggregates
      WHERE master_aggregate_id = $1 AND is_active = TRUE
   ) AS visible`,
  [newId]
);

console.log('\n--- 6. Cleanup ---');
await pool.query(`DELETE FROM gd_aggregate WHERE aggregate_id = $1`, [newId]);
await pool.query(`DELETE FROM aggregates WHERE master_aggregate_id = $1`, [newId]);
console.log('cleaned up');

await pool.end();
