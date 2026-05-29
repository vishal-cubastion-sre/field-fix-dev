#!/usr/bin/env node
/**
 * Create the app database (default name FFP) if it doesn't exist.
 * Connects to the default "postgres" database to run CREATE DATABASE.
 * Run once before migrations: node scripts/create-db.js
 */
import '../load-env.js';
import pg from 'pg';

const dbName = process.env.PG_DATABASE || 'FFP';

const pool = new pg.Pool({
  host: process.env.PG_HOST || 'localhost',
  port: parseInt(process.env.PG_PORT || '5432'),
  database: 'postgres', // connect to default DB to create our DB
  user: process.env.PG_USER,
  password: process.env.PG_PASSWORD,
  ssl: process.env.PG_SSL === 'false' ? false : { rejectUnauthorized: false },
});

async function main() {
  try {
    const res = await pool.query(
      `SELECT 1 FROM pg_database WHERE datname = $1`,
      [dbName]
    );
    if (res.rows.length > 0) {
      console.log(`Database "${dbName}" already exists.`);
      process.exit(0);
      return;
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(dbName)) {
      throw new Error('PG_DATABASE must be a valid identifier (letters, numbers, underscore)');
    }
    await pool.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}"`);
    console.log(`Database "${dbName}" created.`);
  } catch (err) {
    console.error('Error:', err.message);
    if (err.code === '28P01') {
      console.error('\nPassword authentication failed. Check PG_USER and PG_PASSWORD in backend/.env');
      console.error('Default PostgreSQL user is usually "postgres". Set the password you use to log in.');
    }
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();
