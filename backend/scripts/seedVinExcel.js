import XLSX from 'xlsx';
import path from 'path';
import { fileURLToPath } from 'url';
import { query } from '../config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function seedVinsFromExcel() {
    console.log('--- Starting VIN Seeding from Excel ---');

    const excelPath = path.join(__dirname, '../../demo_data/Sample_VIN_List_Demo_Expanded.xlsx');

    try {
        const workbook = XLSX.readFile(excelPath);
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet);

        console.log(`Found ${rows.length} rows in Excel`);

        for (const row of rows) {
            // Expected columns in Excel (hypothetical based on user description):
            // Field Fix Name, Campaign Type, VIN, Status, Assigned Date, Target Date, Labor Hours, Filing Required, Filing Date

            const ffName = row['Field Fix Name'] || 'Sample Campaign';
            const rawType = row['Campaign Type'] || 'Service';
            const vin = row['VIN'];
            const rawStatus = row['Status'] || 'Not Started';

            if (!vin) continue;

            // Mapping Campaign Type
            let campaignType = 'Service';
            if (rawType === 'Recall') campaignType = 'Recall';
            else if (rawType === 'FBR') campaignType = 'Fix Before Registration';

            // Mapping status based on VIN Completed Date
            const completedDate = row['VIN Completed Date'];
            let status = 'pending';
            if (completedDate && completedDate !== '') {
                status = 'completed';
            }

            // 1. Find or Create Field Fix
            let ff = await query('SELECT id FROM field_fixes WHERE LOWER(name) = LOWER($1) LIMIT 1', [ffName]);
            let fieldFixId;

            if (ff.rows.length === 0) {
                console.log(`Creating missing Field Fix: ${ffName}`);

                // Try to find a region ID
                let regionId = null;
                const regionName = row['Region Center'] || 'Others';
                const regionRes = await query('SELECT id FROM regions WHERE LOWER(name) = LOWER($1) OR LOWER(code) = LOWER($1) LIMIT 1', [regionName]);
                if (regionRes.rows.length > 0) {
                    regionId = regionRes.rows[0].id;
                }

                const newFf = await query(`
                  INSERT INTO field_fixes (name, campaign_type, status, region_id)
                  VALUES ($1, $2, $3, $4)
                  RETURNING id
                `, [ffName, campaignType, 'draft', regionId]);
                fieldFixId = newFf.rows[0].id;
            } else {
                fieldFixId = ff.rows[0].id;
            }

            // 2. Insert VIN (Idempotent)
            try {
                await query(`
          INSERT INTO field_fix_vins (
            field_fix_id, vin, status, assigned_date, target_date, labor_hours, filing_required, filing_date
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (field_fix_id, vin) DO UPDATE SET
            status = EXCLUDED.status,
            assigned_date = EXCLUDED.assigned_date,
            target_date = EXCLUDED.target_date,
            labor_hours = EXCLUDED.labor_hours,
            filing_required = EXCLUDED.filing_required,
            filing_date = EXCLUDED.filing_date
        `, [
                    fieldFixId,
                    vin,
                    status,
                    row['Assigned Date'] ? new Date(row['Assigned Date']) : null,
                    row['Target Date'] ? new Date(row['Target Date']) : null,
                    row['Labour Hours'] || row['Labor Hours'] || 0,
                    row['Filing Required'] === 'Yes' || row['Filing Required'] === true,
                    row['Filing Date'] ? new Date(row['Filing Date']) : null
                ]);
            } catch (vinErr) {
                console.error(`Error inserting VIN ${vin}:`, vinErr.message);
            }

            // 3. Update Field Fix Aggregates
            await query(`
        UPDATE field_fixes 
        SET 
          total_vins = (SELECT COUNT(*) FROM field_fix_vins WHERE field_fix_id = $1),
          completed_vins = (SELECT COUNT(*) FROM field_fix_vins WHERE field_fix_id = $1 AND status = 'completed')
        WHERE id = $1
      `, [fieldFixId]);
        }

        console.log('--- VIN Seeding Completed ---');
        return { success: true, count: rows.length };
    } catch (error) {
        console.error('✗ Seeding error:', error);
        throw error;
    }
}
