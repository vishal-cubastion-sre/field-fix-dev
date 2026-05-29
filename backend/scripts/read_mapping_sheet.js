import XLSX from 'xlsx';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const excelPath = join(__dirname, '../documents/Mapping Sheet - Field fix creation.xlsx');

try {
  const workbook = XLSX.readFile(excelPath);

  console.log('=== Available Sheets ===');
  console.log(workbook.SheetNames);
  console.log('\n');

  // Read each sheet
  workbook.SheetNames.forEach(sheetName => {
    console.log(`\n=== Sheet: ${sheetName} ===`);
    const sheet = workbook.Sheets[sheetName];
    const data = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    console.log(`Total rows: ${data.length}`);
    if (data.length > 0) {
      console.log('Columns:', Object.keys(data[0]));
      console.log('\nFirst 5 rows:');
      console.log(JSON.stringify(data.slice(0, 5), null, 2));
    }
  });

} catch (error) {
  console.error('Error reading Excel file:', error.message);
  process.exit(1);
}
