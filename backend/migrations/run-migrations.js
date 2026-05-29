#!/usr/bin/env node
import '../load-env.js';
import { runMigrations } from './migrate.js';

async function main() {
  console.log('Starting migration process...\n');
  
  try {
    await runMigrations();
    console.log('\n✓ All migrations completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('\n✗ Migration failed:', error);
    process.exit(1);
  }
}

main();


