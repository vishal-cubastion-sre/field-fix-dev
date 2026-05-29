import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from '../config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function runMigrations() {
    console.log('--- Checking Database Migrations ---');

    try {
        // Ensure migrations table exists
        await query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

        // Widen version column if it was created with a shorter length (e.g. by Sequelize)
        await query(`ALTER TABLE schema_migrations ALTER COLUMN version TYPE VARCHAR(255)`);

        const migrationsDir = __dirname;
        const files = fs.readdirSync(migrationsDir)
            .filter(f => f.endsWith('.sql'))
            .sort();

        for (const file of files) {
            const migrationName = file.replace('.sql', '');

            const check = await query(
                'SELECT version FROM schema_migrations WHERE version = $1',
                [migrationName]
            );

            if (check.rows.length === 0) {
                try {
                    console.log(`Applying migration: ${migrationName}...`);
                    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
                    await query(sql);
                    await query(
                        'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
                        [migrationName]
                    );
                    console.log(`✓ Migration ${migrationName} applied`);
                } catch (migrationError) {
                    console.error(`✗ Migration ${migrationName} failed:`, migrationError.message);
                }
            }
        }
        console.log('--- Migrations Check Complete ---\n');
    } catch (error) {
        console.error('✗ Migration system error:', error);
    }
}
