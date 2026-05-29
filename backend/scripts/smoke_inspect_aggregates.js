import '../load-env.js';
import pool from '../config/database.js';

async function dump(label, sql, params = []) {
  console.log(`\n=== ${label} ===`);
  try {
    const r = await pool.query(sql, params);
    console.log(`rows: ${r.rowCount}`);
    console.log(r.rows.slice(0, 50));
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
  }
}

await dump(
  'aggregates after sync',
  `SELECT id::text, code, name, is_active, master_aggregate_id
     FROM aggregates
    ORDER BY is_active DESC, name`
);

await dump(
  'sub_aggregates after sync',
  `SELECT id::text, aggregate_id::text, code, name, is_active, master_subaggregate_id
     FROM sub_aggregates
    ORDER BY name`
);

await dump(
  'existing field_fixes.aggregate_id resolution (after sync)',
  `SELECT ff.aggregate_id::text, a.name, a.is_active, COUNT(*) AS cnt
     FROM field_fixes ff
     LEFT JOIN aggregates a ON a.id = ff.aggregate_id
    WHERE ff.aggregate_id IS NOT NULL
    GROUP BY ff.aggregate_id, a.name, a.is_active`
);

await pool.end();
