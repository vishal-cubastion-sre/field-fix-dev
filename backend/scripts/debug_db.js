import { query } from '../config/database.js';

async function run() {
    try {
        const res = await query("SELECT column_name FROM information_schema.columns WHERE table_name = 'field_fixes'");
        console.log('Columns in field_fixes:', res.rows.map(row => row.column_name));

        const resVins = await query("SELECT column_name FROM information_schema.columns WHERE table_name = 'field_fix_vins'");
        console.log('Columns in field_fix_vins:', resVins.rows.map(row => row.column_name));

        process.exit(0);
    } catch (e) {
        console.error('Error:', e);
        process.exit(1);
    }
}

run();
