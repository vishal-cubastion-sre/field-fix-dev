import XLSX from 'xlsx';
const wb = XLSX.readFile('demo_data/Sample_VIN_List_Demo_Expanded.xlsx');
const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
if (data.length > 0) {
    console.log('--- COLUMNS ---');
    Object.keys(data[0]).forEach(k => console.log(`[${k}]`));
    console.log('--- SAMPLE ---');
    console.log(JSON.stringify(data[0], null, 2));
} else {
    console.log('No data found');
}
