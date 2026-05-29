import { query } from './config/database.js';
import { seedVinsFromExcel } from './scripts/seedVinExcel.js';

async function run() {
    try {
        console.log('--- Checking DB status ---');
        try {
            const ffCols = await query("SELECT column_name FROM information_schema.columns WHERE table_name = 'field_fixes'");
            console.log('field_fixes columns:', ffCols.rows.map(r => r.column_name));

            const vinCols = await query("SELECT column_name FROM information_schema.columns WHERE table_name = 'field_fix_vins'");
            console.log('field_fix_vins columns:', vinCols.rows.map(r => r.column_name));
        } catch (dbErr) {
            console.error('Failed to inspect tables:', dbErr.message);
        }

        await seedVinsFromExcel();
        console.log('Seeding successful');
        process.exit(0);
    } catch (e) {
        console.error('Seeding failed:', e);
        process.exit(1);
    }
}

run();
