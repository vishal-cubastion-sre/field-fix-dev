
import XLSX from 'xlsx';
import path from 'path';

const filePath = '/Users/mayanksharma/Documents/GitHub/field-fix-portal-dev/backend/create_ff_documents/002_Template_order (1).xlsx';
const workbook = XLSX.readFile(filePath);
const sheetName = workbook.SheetNames[0];
const worksheet = workbook.Sheets[sheetName];
const data = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

console.log('Excel Template Structure (First 20 rows):');
console.log(JSON.stringify(data.slice(0, 20), null, 2));
