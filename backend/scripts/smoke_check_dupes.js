import '../load-env.js';
import pool from '../config/database.js';

console.log('\nAggregate counts:');
const c = await pool.query(`
  SELECT COUNT(*)::int AS total,
         COUNT(master_aggregate_id)::int AS linked,
         COUNT(*) FILTER (WHERE master_aggregate_id IS NULL)::int AS legacy_only
    FROM aggregates
   WHERE is_active = TRUE
`);
console.log(c.rows);

console.log('\nDuplicate names (same case-insensitive name across legacy/MM):');
const dupes = await pool.query(`
  SELECT lower(name) AS lname,
         array_agg(id::text || ' (mm=' || COALESCE(master_aggregate_id::text,'null') || ')') AS rows,
         COUNT(*)::int AS n
    FROM aggregates
   WHERE is_active = TRUE
   GROUP BY lower(name)
  HAVING COUNT(*) > 1
`);
console.log(dupes.rows);

console.log('\nMaster Model row "Transmission":');
const tx = await pool.query(`
  SELECT aggregate_id::text, aggregate_code, aggregate_name, is_active
    FROM gd_aggregate
   WHERE lower(aggregate_name) = 'transmission'
`);
console.log(tx.rows);

console.log('\nLegacy aggregates rows "transmission":');
const tx2 = await pool.query(`
  SELECT id::text, code, name, is_active, master_aggregate_id
    FROM aggregates
   WHERE lower(name) = 'transmission'
`);
console.log(tx2.rows);

await pool.end();
