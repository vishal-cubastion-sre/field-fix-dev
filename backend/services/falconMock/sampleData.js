/**
 * Deterministic sample “Falcon DB” for mocking integrations.
 *
 * The PDFs do not define the actual Falcon persistence; we only need stable sample results
 * while strictly matching request/response/file formats.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FFP_TSV_PATH = path.join(__dirname, 'ffp_sample_api2.tsv');

function norm(s) {
  return String(s || '').trim().toUpperCase();
}

function deterministicHashInt(input, modulo) {
  // Deterministic mock seeding only — not used for passwords or secrets.
  const h = crypto.createHash('sha256').update(String(input)).digest();
  // Use first 6 bytes (48 bits) -> safe int in JS
  const n =
    h[0] * 0x10000000000 +
    h[1] * 0x100000000 +
    h[2] * 0x1000000 +
    h[3] * 0x10000 +
    h[4] * 0x100 +
    h[5];
  return modulo > 0 ? n % modulo : n;
}

/** PDF assumption: FFP Wsccode is 6 chars; Falcon FF codes are 8 chars; logic not fully specified in PDF text. */
export function deriveFalconFieldFixCodesFromWsccode(wsccode) {
  // Keep deterministic and transparent:
  // - If Wsccode starts with a letter, expand to 8 by prefixing 'C0' + stripping non-alnum.
  // - Else left-pad with '0' up to 8.
  const raw = norm(wsccode).replace(/[^A-Z0-9]/g, '');
  if (!raw) return [];
  if (/^[A-Z]/.test(raw)) {
    const base = (raw + '00000000').slice(0, 6);
    return [`C0${base}`.slice(0, 8)];
  }
  return [raw.padStart(8, '0').slice(0, 8)];
}

function seededVinsForKey(key) {
  const k = norm(key);
  // Fixed pool with some VIN-like and chassis-like strings.
  return [
    `MEC2412BBGP0${k.slice(0, 6).padEnd(6, '0')}`.slice(0, 17),
    `JL6BNK1A6HK${k.slice(0, 6).padEnd(6, '0')}`.slice(0, 17),
    `WDB${k.slice(0, 8).padEnd(14, '0')}XXX`.slice(0, 17),
    `CHS${k.slice(0, 8).padEnd(14, '0')}YYY`.slice(0, 17), // chassis-like
  ].map((v) => v.toUpperCase());
}

export function isWsccodeAvailableInFalcon(wsccode) {
  // Sample validation: treat wsccode with at least 4 alnum as “available”.
  const raw = norm(wsccode).replace(/[^A-Z0-9]/g, '');
  return raw.length >= 4;
}

export function matchRequestVinsAgainstFalcon(wsccode, requestVins) {
  const pool = new Set(seededVinsForKey(wsccode));
  // Compare against both VIN and chassis fields -> in mock they share the same pool.
  const input = (Array.isArray(requestVins) ? requestVins : []).map(norm).filter(Boolean);
  return input.filter((v) => pool.has(v));
}

export function buildVinFileCsv(wsccode) {
  // The VINFile PDF shows a sample filename and indicates the file is a CSV; columns are not enumerated in the text.
  // We will generate a single-column CSV called VIN, which is the minimal safe assumption for a “VIN list file”.
  const vins = seededVinsForKey(wsccode).filter((v) => /^[A-HJ-NPR-Z0-9]{17}$/.test(v)); // 17-char VIN-ish
  const header = ['VIN'];
  const lines = [header.join(',')];
  vins.forEach((v) => lines.push(v));
  return lines.join('\n');
}

export function buildFieldFixPortalBatchCsv({ dateYYYYMMDD, n }) {
  // Contract fields per FS_FPS-4253:
  // DistributorCode, DistributorName, VIN, FieldFixCode, ClaimNumber, OverallClaimStatus
  const header = ['DistributorCode', 'DistributorName', 'VIN', 'FieldFixCode', 'ClaimNumber', 'OverallClaimStatus'];
  const rows = [
    {
      DistributorCode: 'A0000496',
      DistributorName: 'KTB - Indonesia',
      VIN: 'MEC2412BBGP027174',
      FieldFixCode: 'C0057910',
      ClaimNumber: '201901808864',
      OverallClaimStatus: 'ACCEPTED',
    },
    {
      DistributorCode: 'A0001544',
      DistributorName: 'MFTA',
      VIN: 'JL6BNK1A6HK001982',
      FieldFixCode: 'C1009710',
      ClaimNumber: '201706315728',
      OverallClaimStatus: 'ACCEPTED',
    },
    {
      DistributorCode: 'A0000496',
      DistributorName: 'KTB - Indonesia',
      VIN: 'WDB00000000000001',
      FieldFixCode: 'C0057910',
      ClaimNumber: '201901808865',
      OverallClaimStatus: 'PENDING',
    },
    {
      DistributorCode: 'A0000496',
      DistributorName: 'KTB - Indonesia',
      VIN: 'WDB00000000000002',
      FieldFixCode: 'C0057910',
      ClaimNumber: '201901808866',
      OverallClaimStatus: 'REJECTED',
    },
  ];

  const escape = (val) => {
    const s = String(val ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [header.join(',')];
  rows.forEach((r) => {
    lines.push(header.map((h) => escape(r[h])).join(','));
  });
  return lines.join('\n');
}

/* -----------------------------------------------------------------------
 *  Builders for the Budget Monitoring + Parts Details dashboards.
 *  Used by the in-process Falcon HTTP mock at backend/routes/falconMock.js.
 *  (The legacy CLI seeder backend/seeders/falcon-and-d2s-seeder.js
 *  has been retired; Falcon / D2S feed tables are now populated
 *  exclusively through the dedicated CSV upload tabs in the Data
 *  Management Console.)
 * --------------------------------------------------------------------- */

/**
 * Parse the bundled FFP API #2 TSV and return one D2S allocation row per
 * (sold_to_code, kit_part_number).  Schema mirrors `d2s_parts_allocations`.
 */
export function buildD2sAllocations() {
  if (!fs.existsSync(FFP_TSV_PATH)) {
    return [];
  }
  const raw = fs.readFileSync(FFP_TSV_PATH, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) return [];

  // Header columns (tab-separated):
  // Cl. \t Customer \t Name 1 \t Material \t Possible Order Quantity \t
  // Orders Created Qty \t Allocated Quantity \t Total Shipment Qty \t
  // Recall Quantity \t Dealer Stock Quantity \t Created \t Created by \t
  // Chngd On \t Changed by \t Affected vehicles
  const toIntOrZero = (v) => {
    const n = parseInt(String(v || '').trim(), 10);
    return Number.isFinite(n) ? n : 0;
  };
  const toDateOrNull = (v) => {
    const s = String(v || '').trim();
    if (!s) return null;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  };

  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('\t');
    if (cols.length < 4) continue;
    const cl = String(cols[0] || '').trim();
    const sold_to_code = String(cols[1] || '').trim();
    const customer_name = String(cols[2] || '').trim() || null;
    const kit_part_number = String(cols[3] || '').trim();
    if (!sold_to_code || !kit_part_number) continue;

    out.push({
      cl,
      sold_to_code,
      customer_name,
      kit_part_number,
      possible_order_qty: toIntOrZero(cols[4]),
      orders_created_qty: toIntOrZero(cols[5]),
      allocated_qty: toIntOrZero(cols[6]),
      total_shipment_qty: toIntOrZero(cols[7]),
      recall_qty: toIntOrZero(cols[8]),
      dealer_stock_qty: toIntOrZero(cols[9]),
      changed_on: toDateOrNull(cols[12]),
      changed_by: (String(cols[13] || '').trim() || null),
    });
  }
  return out;
}

/**
 * For a given list of master CFT records (with kit_part_number + parts_json),
 * return the unique flat set of kit part numbers that the CFT "owns".
 * Plan: master_cft_data.kit_part_number plus every parts_json[*].kitPartNumber.
 */
export function flatKitsForMasterCft(masterCft) {
  const set = new Set();
  if (masterCft?.kit_part_number) set.add(String(masterCft.kit_part_number).trim());
  let parts = masterCft?.parts_json;
  if (typeof parts === 'string') {
    try { parts = JSON.parse(parts); } catch { parts = []; }
  }
  if (Array.isArray(parts)) {
    for (const p of parts) {
      const kpn = p?.kitPartNumber || p?.kit_part_number;
      if (kpn) set.add(String(kpn).trim());
    }
  }
  return [...set].filter(Boolean);
}

/**
 * Build deterministic Falcon work orders from existing field_fix_vins rows.
 *
 * Inputs are plain objects (no DB pool needed).  One falcon_work_orders row
 * per (work_order_number, vin); WOs are grouped to mimic Falcon shipping a
 * single work order per service event.  cft_number is denormalized.
 */
export function buildFalconWorkOrders({ fieldFixes, masterCftByCft, fieldFixVins, soldToPool }) {
  const out = [];
  if (!Array.isArray(fieldFixes) || !Array.isArray(fieldFixVins)) return out;

  const cftByFf = new Map();
  for (const ff of fieldFixes) {
    const cft = ff?.ff_qm_code_number || ff?.cft_number || null;
    if (cft) cftByFf.set(ff.id, cft);
  }

  const vinsByFf = new Map();
  for (const v of fieldFixVins) {
    const ffId = v?.field_fix_id;
    if (!ffId) continue;
    if (!vinsByFf.has(ffId)) vinsByFf.set(ffId, []);
    vinsByFf.get(ffId).push(v);
  }

  const sold = Array.isArray(soldToPool) && soldToPool.length > 0 ? soldToPool : [null];

  for (const ff of fieldFixes) {
    const cft = cftByFf.get(ff.id);
    if (!cft) continue;
    const masterCft = masterCftByCft?.get?.(cft) || null;
    const kits = flatKitsForMasterCft(masterCft || { kit_part_number: cft });
    if (kits.length === 0) continue;

    const ffVins = vinsByFf.get(ff.id) || [];
    if (ffVins.length === 0) continue;

    ffVins.forEach((v, idx) => {
      const kit_part_number = kits[deterministicHashInt(`${cft}|${v.vin}`, kits.length)];
      const work_order_number = `C0${(deterministicHashInt(`${cft}|${v.vin}|${idx}`, 9_000_000) + 1_000_000)}`.slice(0, 9);
      const sold_to_code = v.sold_to_code || sold[deterministicHashInt(v.vin, sold.length)];

      // status: ~70% completed (roughly matches the demo so VIN % completion
      // is meaningful).  Anything else is in_progress.
      const isCompleted = deterministicHashInt(`status|${v.vin}`, 100) < 70;
      // Determinic completion date: spread across last 180 days when no
      // existing completion_date is available.
      const baseDate = v.completion_date
        ? new Date(v.completion_date)
        : new Date(Date.now() - (deterministicHashInt(`date|${v.vin}`, 180) + 1) * 86_400_000);
      const completion_date = isCompleted ? baseDate.toISOString().slice(0, 10) : null;
      const data_received_date = isCompleted
        ? new Date(baseDate.getTime() + 86_400_000).toISOString().slice(0, 10)
        : null;

      out.push({
        work_order_number,
        vin: v.vin,
        kit_part_number,
        cft_number: cft,
        sold_to_code,
        country_id: v.country_id || null,
        completion_date,
        data_received_date,
        status: isCompleted ? 'completed' : 'in_progress',
      });
    });
  }
  return out;
}

/**
 * Build deterministic per-WO cost rows in JPY for the four expense buckets.
 * Identical inputs always produce identical outputs (seeded by WO number).
 */
export function buildFalconWorkOrderCosts(workOrders) {
  const seen = new Set();
  const out = [];
  if (!Array.isArray(workOrders)) return out;

  for (const wo of workOrders) {
    const won = wo?.work_order_number;
    if (!won || seen.has(won)) continue;
    seen.add(won);

    // Per-WO budget mix (rough but realistic): 40% parts, 35% labor,
    // 15% non-OE, 10% services.  Total seeded between 30,000 and 130,000 JPY.
    const total = 30_000 + deterministicHashInt(`total|${won}`, 100_000);
    const cost_part_jpy = Math.round(total * 0.40);
    const cost_labor_jpy = Math.round(total * 0.35);
    const cost_non_oe_jpy = Math.round(total * 0.15);
    const cost_services_jpy = total - cost_part_jpy - cost_labor_jpy - cost_non_oe_jpy;

    out.push({
      work_order_number: won,
      cost_part_jpy,
      cost_labor_jpy,
      cost_non_oe_jpy,
      cost_services_jpy,
    });
  }
  return out;
}

/**
 * Build a deterministic sold-to -> country mapping by round-robin'ing the
 * given list of sold-to codes across the supplied countries pool.
 */
export function buildSoldToCountryMap(soldToCodes, countriesPool) {
  if (!Array.isArray(soldToCodes) || !Array.isArray(countriesPool) || countriesPool.length === 0) {
    return [];
  }
  const out = [];
  const seen = new Set();
  for (const code of soldToCodes) {
    const c = String(code || '').trim();
    if (!c || seen.has(c)) continue;
    seen.add(c);
    const target = countriesPool[deterministicHashInt(c, countriesPool.length)];
    out.push({
      sold_to_code: c,
      country_id: target?.id || null,
      country_code: target?.country_code || target?.code || null,
      country_name: target?.country_name || target?.name || null,
      source: 'mock',
    });
  }
  return out;
}

