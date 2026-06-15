#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import PizZip from 'pizzip';

const file = process.argv[2] || path.join('create_ff_documents', 'C00985 SC Notification eCanter Flasher bulb_KTB 1.docx');
const buf = fs.readFileSync(file);
const zip = new PizZip(buf);
const xml = zip.file('word/document.xml')?.asText() || '';
const re = new RegExp('<w:t[^>]*>([^<]{15,})</w:t>', 'g');
let m;
const long = [];
while ((m = re.exec(xml))) long.push(m[1]);
console.log('\n--- Long text runs ---');
long.forEach((t) => console.log(JSON.stringify(t.slice(0, 120))));
