import '../load-env.js';
import pool from '../config/database.js';
import { MasterDataModel } from '../models/MasterDataModel.js';

console.log('\n--- MasterDataModel.getAggregates() ---');
const aggs = await MasterDataModel.getAggregates();
console.log(`returned: ${aggs.length} rows`);
console.log('sample:', aggs.slice(0, 5));

console.log('\n--- MasterDataModel.getSubAggregates(null) ---');
const subs = await MasterDataModel.getSubAggregates();
console.log(`returned: ${subs.length} rows`);
console.log('sample:', subs.slice(0, 5));

if (aggs[0]) {
  console.log(`\n--- MasterDataModel.getSubAggregates('${aggs[0].id}') ---`);
  const subsFiltered = await MasterDataModel.getSubAggregates(aggs[0].id);
  console.log(`returned: ${subsFiltered.length} rows under "${aggs[0].name}"`);
  console.log(subsFiltered);
}

// Pick the Engine aggregate (well-populated in legacy seeds) and check.
const engine = aggs.find((a) => a.name === 'Engine');
if (engine) {
  console.log(`\n--- MasterDataModel.getSubAggregates('${engine.id}') (Engine) ---`);
  const engSubs = await MasterDataModel.getSubAggregates(engine.id);
  console.log(`returned: ${engSubs.length} rows`);
  console.log(engSubs);
}

await pool.end();
