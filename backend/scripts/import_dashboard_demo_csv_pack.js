#!/usr/bin/env node
/*
  Dashboard demo CSV pack importer.

  Reads a zipped pack (default: ./ffp_dashboard_demo_csv_pack.zip) and
  performs safe upserts into existing portal tables, in the dependency
  order defined inside the pack's 00_load_order.csv.

  Usage:
    node backend/scripts/import_dashboard_demo_csv_pack.js [path/to/pack.zip] [--dry-run]

  Environment:
    PG_HOST, PG_PORT, PG_DATABASE, PG_USER, PG_PASSWORD, PG_SSL
    (same as backend runtime; loaded via backend/load-env.js)

  Design highlights:
    - All work runs inside a single DB transaction; on error the import
      rolls back, so a half-loaded state is impossible.
    - Schema-resilient: columns the live DB does not yet have are
      silently dropped from inserts (with a one-time warning), so the
      script works across migration drift.
    - Existing rows are preserved: reference tables (regions, countries,
      vehicle_models, aggregates, sub_aggregates, users, roles, …) are
      upserted on their natural keys and the existing PK is kept. A
      CSV-to-DB ID remap is built so dependent rows (e.g. field_fixes)
      have their FK columns rewritten to the live PKs before insert.
    - Postgres SERIAL/BIGSERIAL sequences are realigned at the end to
      avoid PK collisions on future inserts.
    - Missing destination tables (e.g. the 075 staging table when
      migrations haven't been run yet) are detected and the file is
      skipped with a clear warning instead of aborting the run.
*/

import '../load-env.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import PizZip from 'pizzip';
import { getClient } from '../config/database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------- CSV parsing (RFC 4180-ish; quoted fields with commas/newlines/escaped quotes) ----------

function parseCsv(text) {
    if (!text) return [];
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = [];
    let field = '';
    let row = [];
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                row.push(field);
                field = '';
            } else if (ch === '\n' || ch === '\r') {
                if (ch === '\r' && text[i + 1] === '\n') i++;
                row.push(field);
                field = '';
                rows.push(row);
                row = [];
            } else {
                field += ch;
            }
        }
    }
    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }
    if (!rows.length) return [];
    const header = rows.shift().map((h) => h.trim());
    const records = [];
    for (const r of rows) {
        if (r.length === 1 && r[0] === '') continue;
        const rec = {};
        for (let i = 0; i < header.length; i++) {
            rec[header[i]] = r[i] !== undefined ? r[i] : '';
        }
        records.push(rec);
    }
    return records;
}

// ---------- typed coercion helpers ----------

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

const toText = (v) => (isEmpty(v) ? null : String(v));

const toBool = (v) => {
    if (isEmpty(v)) return null;
    const s = String(v).trim().toLowerCase();
    if (['true', 't', '1', 'y', 'yes'].includes(s)) return true;
    if (['false', 'f', '0', 'n', 'no'].includes(s)) return false;
    return null;
};

const toInt = (v) => {
    if (isEmpty(v)) return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.trunc(n) : null;
};

const toNum = (v) => {
    if (isEmpty(v)) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};

const toTs = (v) => (isEmpty(v) ? null : String(v));
const toDate = (v) => (isEmpty(v) ? null : String(v));
const toUuid = (v) => (isEmpty(v) ? null : String(v).trim());

const toJson = (v) => {
    if (isEmpty(v)) return null;
    const s = String(v).trim();
    try {
        JSON.parse(s);
        return s;
    } catch {
        return null;
    }
};

// Parse PostgreSQL array literal like {"a","b","c"} or {a,b,c} into JS string array.
function toPgTextArray(v) {
    if (isEmpty(v)) return null;
    const s = String(v).trim();
    if (s === '{}' || s === '') return [];
    if (!s.startsWith('{') || !s.endsWith('}')) return null;
    const inner = s.slice(1, -1);
    const items = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (inQuotes) {
            if (ch === '"' && inner[i + 1] === '"') {
                cur += '"';
                i++;
            } else if (ch === '"') {
                inQuotes = false;
            } else if (ch === '\\' && inner[i + 1] === '"') {
                cur += '"';
                i++;
            } else {
                cur += ch;
            }
        } else {
            if (ch === '"') {
                inQuotes = true;
            } else if (ch === ',') {
                items.push(cur);
                cur = '';
            } else {
                cur += ch;
            }
        }
    }
    if (cur !== '' || items.length > 0) items.push(cur);
    return items
        .map((x) => x.trim())
        .filter((x) => x.length > 0);
}

// ---------- schema introspection ----------

async function tableExists(client, table) {
    const r = await client.query(
        `SELECT 1 FROM information_schema.tables
         WHERE table_schema = current_schema() AND table_name = $1`,
        [table]
    );
    return r.rowCount > 0;
}

async function getExistingColumns(client, table) {
    const r = await client.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = $1`,
        [table]
    );
    return new Set(r.rows.map((row) => row.column_name));
}

// ---------- ID remap across reference tables ----------

const idRemaps = new Map(); // tableName -> Map<csvIdString, dbId>

function rewriteFks(rows, fkRemap) {
    if (!fkRemap || !Object.keys(fkRemap).length) return;
    for (const r of rows) {
        for (const [col, refTable] of Object.entries(fkRemap)) {
            const v = r[col];
            if (v == null || v === '') continue;
            const remap = idRemaps.get(refTable);
            if (remap && remap.has(String(v))) {
                r[col] = remap.get(String(v));
            }
        }
    }
}

function splitCountryTokens(raw) {
    if (raw == null) return [];
    return String(raw)
        .split(/[|,]/)
        .map((s) => s.trim())
        .filter(Boolean);
}

function safeJsonArray(v) {
    if (!v) return [];
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') {
        try {
            const parsed = JSON.parse(v);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }
    return [];
}

function trimToNull(v) {
    if (v == null) return null;
    const s = String(v).trim();
    return s === '' ? null : s;
}

async function buildCountryLookupMaps(client) {
    if (!(await tableExists(client, 'countries'))) {
        return { byCode: new Map(), byName: new Map() };
    }
    const r = await client.query(`SELECT id, code, name FROM countries`);
    const byCode = new Map();
    const byName = new Map();
    for (const row of r.rows) {
        if (row.code) byCode.set(String(row.code).trim().toUpperCase(), row.id);
        if (row.name) byName.set(String(row.name).trim().toLowerCase(), row.id);
    }
    return { byCode, byName };
}

async function enrichMasterCftRows(client, csvRows) {
    const { byCode, byName } = await buildCountryLookupMaps(client);
    return csvRows.map((row) => {
        const wscCode = toText(row.wsc_code);
        const tokens = splitCountryTokens(row.countries);
        const countryIds = [
            ...new Set(
                tokens
                    .map((token) => {
                        const upper = token.toUpperCase();
                        if (/^[A-Z]{2}$/.test(upper)) return byCode.get(upper) ?? null;
                        return byName.get(token.toLowerCase()) ?? null;
                    })
                    .filter(Boolean)
            ),
        ];
        return {
            ...row,
            country_ids: countryIds,
            // Keep shape compatible with existing UI contract.
            wsc_codes: wscCode ? [{ wsc_code: wscCode }] : [],
        };
    });
}

function extractFieldFixPartsFromMaster(ffRow, masterRow) {
    const out = [];
    const parts = safeJsonArray(masterRow.parts_json);
    if (parts.length === 0) return out;

    const pushPart = ({
        fieldFixId,
        partNumber,
        description = null,
        descriptionJap = null,
        quantity = 1,
        orderType = 'FOC',
        isAlternative = false,
        sourceOfSupply = null,
    }) => {
        const pn = trimToNull(partNumber);
        if (!pn) return;
        out.push({
            field_fix_id: fieldFixId,
            part_number: pn,
            description: trimToNull(description),
            description_jap: trimToNull(descriptionJap),
            quantity_per_vin: Number.isFinite(Number(quantity)) ? Math.max(1, Number(quantity)) : 1,
            order_type: trimToNull(orderType) || 'FOC',
            is_alternative: Boolean(isAlternative),
            source_of_supply: trimToNull(sourceOfSupply),
        });
    };

    const hasStructuredKits = parts.some((p) => Array.isArray(p?.childParts) && p.childParts.length > 0);
    if (hasStructuredKits) {
        for (const kit of parts) {
            pushPart({
                fieldFixId: ffRow.id,
                partNumber: kit.kitPartNumber ?? kit.kit_part_number,
                description: kit.descriptionEN ?? kit.description_en ?? kit.description,
                descriptionJap: kit.descriptionJAP ?? kit.description_jap,
                quantity: kit.noOfUnits ?? kit.quantity ?? 1,
                orderType: kit.orderType ?? kit.order_type ?? 'FOC',
                isAlternative: false,
                sourceOfSupply: kit.sourceOfSupply ?? kit.source_of_supply,
            });
            for (const child of Array.isArray(kit.childParts) ? kit.childParts : []) {
                pushPart({
                    fieldFixId: ffRow.id,
                    partNumber: child.partNumber ?? child.part_number,
                    description: child.description ?? child.descriptionEN ?? child.description_en,
                    descriptionJap: child.descriptionJAP ?? child.description_jap,
                    quantity: child.quantity ?? child.noOfUnits ?? 1,
                    orderType: kit.orderType ?? kit.order_type ?? 'FOC',
                    isAlternative: true,
                    sourceOfSupply: kit.sourceOfSupply ?? kit.source_of_supply,
                });
            }
        }
        return out;
    }

    // CSV demo pack shape: flat child-part rows. Create one parent kit row first
    // so UI grouping (kit + alternatives) works in Field Fix detail.
    pushPart({
        fieldFixId: ffRow.id,
        partNumber: ffRow.kit_part_number ?? masterRow.kit_part_number,
        description: ffRow.name ? `${ffRow.name} kit` : null,
        quantity: 1,
        orderType: 'FOC',
        isAlternative: false,
    });

    for (const child of parts) {
        pushPart({
            fieldFixId: ffRow.id,
            partNumber: child.partNumber ?? child.part_number ?? child.kitPartNumber ?? child.kit_part_number,
            description: child.description ?? child.descriptionEN ?? child.description_en,
            descriptionJap: child.descriptionJAP ?? child.description_jap,
            quantity: child.quantity ?? child.noOfUnits ?? 1,
            orderType: child.orderType ?? child.order_type ?? 'FOC',
            isAlternative: true,
            sourceOfSupply: child.sourceOfSupply ?? child.source_of_supply,
        });
    }

    return out;
}

async function backfillFieldFixPartsFromMasterCft(client, cftNumbers) {
    const cfts = [...new Set((cftNumbers || []).map((c) => String(c || '').trim()).filter(Boolean))];
    if (cfts.length === 0) return { fieldFixes: 0, parts: 0 };
    if (!(await tableExists(client, 'field_fix_parts'))) return { fieldFixes: 0, parts: 0 };

    const ffRes = await client.query(
        `SELECT ff.id, ff.cft_number, ff.name, ff.kit_part_number, m.parts_json, m.kit_part_number AS master_kit_part_number
         FROM field_fixes ff
         JOIN master_cft_data m ON m.cft_number = ff.cft_number
         WHERE ff.cft_number = ANY($1::text[])`,
        [cfts]
    );
    if (ffRes.rows.length === 0) return { fieldFixes: 0, parts: 0 };

    const fieldFixIds = ffRes.rows.map((r) => r.id);
    await client.query(`DELETE FROM field_fix_parts WHERE field_fix_id = ANY($1::uuid[])`, [fieldFixIds]);

    const rows = [];
    for (const ff of ffRes.rows) {
        rows.push(
            ...extractFieldFixPartsFromMaster(
                ff,
                { ...ff, kit_part_number: ff.master_kit_part_number, parts_json: ff.parts_json }
            )
        );
    }
    if (rows.length === 0) return { fieldFixes: ffRes.rows.length, parts: 0 };

    const cols = [
        'field_fix_id',
        'part_number',
        'description',
        'description_jap',
        'quantity_per_vin',
        'order_type',
        'is_alternative',
        'source_of_supply',
    ];
    const sql = `INSERT INTO field_fix_parts (${cols.join(', ')})
VALUES __VALUES__`;
    await batchUpsert(client, sql, cols, rows, 300);
    return { fieldFixes: ffRes.rows.length, parts: rows.length };
}

async function buildRemap(client, table, idCol, naturalKeyCols, rows) {
    const remap = idRemaps.get(table) || new Map();
    for (const r of rows) {
        if (naturalKeyCols.some((c) => r[c] == null || r[c] === '')) continue;
        const whereSql = naturalKeyCols.map((c, i) => `${c} = $${i + 1}`).join(' AND ');
        const params = naturalKeyCols.map((c) => r[c]);
        const res = await client.query(
            `SELECT ${idCol} AS db_id FROM ${table} WHERE ${whereSql} LIMIT 1`,
            params
        );
        if (res.rows[0]) {
            const csvId = r[idCol];
            const dbId = res.rows[0].db_id;
            if (csvId != null && String(csvId) !== String(dbId)) {
                remap.set(String(csvId), dbId);
            }
        }
    }
    idRemaps.set(table, remap);
}

// ---------- generic batched upsert ----------

async function batchUpsert(client, sqlTemplate, columns, rows, batchSize = 200) {
    if (!rows.length) return 0;
    let processed = 0;
    for (let i = 0; i < rows.length; i += batchSize) {
        const chunk = rows.slice(i, i + batchSize);
        const valuesSql = [];
        const params = [];
        chunk.forEach((row, idx) => {
            const placeholders = columns.map((_, col) => `$${idx * columns.length + col + 1}`);
            valuesSql.push(`(${placeholders.join(', ')})`);
            for (const col of columns) {
                params.push(row[col] !== undefined ? row[col] : null);
            }
        });
        const sql = sqlTemplate.replace('__VALUES__', valuesSql.join(',\n  '));
        await client.query(sql, params);
        processed += chunk.length;
    }
    return processed;
}

// ---------- generic table importer driven by a declarative config ----------

const droppedColumnWarned = new Set();

async function importTable(client, config, csvRows) {
    const {
        table,
        conflict,
        idCol = 'id',
        idColIsSerial = false,
        naturalKey,
        fkRemap = {},
        mapper,
        batchSize = 200,
    } = config;

    if (!(await tableExists(client, table))) {
        console.warn(
            `  ! ${table}: table does not exist in DB — skipping file (run \`npm run migrate\` first)`
        );
        return { rows: 0, skipped: true };
    }

    const existing = await getExistingColumns(client, table);
    let sourceRows = csvRows;
    if (typeof config.preprocessRows === 'function') {
        sourceRows = await config.preprocessRows(client, sourceRows);
    }
    const mapped = sourceRows.map((r) => mapper(r));
    rewriteFks(mapped, fkRemap);

    if (!mapped.length) return { rows: 0, skipped: false };

    const requestedCols = Array.from(new Set(mapped.flatMap((r) => Object.keys(r))));
    const dropped = requestedCols.filter((c) => !existing.has(c));
    if (dropped.length) {
        const key = `${table}:${dropped.join(',')}`;
        if (!droppedColumnWarned.has(key)) {
            console.warn(
                `  ! ${table}: skipping CSV columns absent from DB: ${dropped.join(', ')}`
            );
            droppedColumnWarned.add(key);
        }
    }

    let cols = requestedCols.filter((c) => existing.has(c));
    if (idColIsSerial) {
        cols = cols.filter((c) => c !== idCol);
    }
    if (!cols.length) {
        throw new Error(`${table}: no overlapping columns to insert`);
    }

    for (const c of conflict) {
        if (!cols.includes(c) && !(idColIsSerial && c === idCol)) {
            throw new Error(`${table}: required conflict column "${c}" missing from insert columns`);
        }
    }

    const updateCols = cols.filter((c) => !conflict.includes(c) && c !== idCol);
    const updateClause = updateCols.length
        ? `DO UPDATE SET ${updateCols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}`
        : 'DO NOTHING';

    const sql = `INSERT INTO ${table} (${cols.join(', ')})
VALUES __VALUES__
ON CONFLICT (${conflict.join(', ')}) ${updateClause}`;

    await batchUpsert(client, sql, cols, mapped, batchSize);

    if (naturalKey && naturalKey.length) {
        await buildRemap(client, table, idCol, naturalKey, mapped);
    }

    return { rows: mapped.length, skipped: false };
}

// ---------- per-file configs (mapping + conflict + FK refs) ----------

const TABLE_CONFIGS = [
    {
        file: '01_regions.csv',
        table: 'regions',
        conflict: ['code'],
        naturalKey: ['code'],
        mapper: (r) => ({
            id: toUuid(r.id),
            code: toText(r.code),
            name: toText(r.name),
            description: toText(r.description),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '02_countries.csv',
        table: 'countries',
        conflict: ['region_id', 'code'],
        naturalKey: ['region_id', 'code'],
        fkRemap: { region_id: 'regions' },
        mapper: (r) => ({
            id: toUuid(r.id),
            region_id: toUuid(r.region_id),
            code: toText(r.code),
            name: toText(r.name),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
            wsc_market_bucket_id: toUuid(r.wsc_market_bucket_id),
        }),
    },
    {
        file: '03_vehicle_models.csv',
        table: 'vehicle_models',
        conflict: ['model_code'],
        naturalKey: ['model_code'],
        mapper: (r) => ({
            id: toUuid(r.id),
            category: toText(r.category),
            model_code: toText(r.model_code),
            name: toText(r.name),
            description: toText(r.description),
            // dropped silently if not in DB:
            segment_code: toText(r.segment_code),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '04_aggregates.csv',
        table: 'aggregates',
        conflict: ['name'],
        naturalKey: ['name'],
        mapper: (r) => ({
            id: toUuid(r.id),
            name: toText(r.name),
            description: toText(r.description),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '05_sub_aggregates.csv',
        table: 'sub_aggregates',
        conflict: ['aggregate_id', 'name'],
        naturalKey: ['aggregate_id', 'name'],
        fkRemap: { aggregate_id: 'aggregates' },
        mapper: (r) => ({
            id: toUuid(r.id),
            aggregate_id: toUuid(r.aggregate_id),
            name: toText(r.name),
            description: toText(r.description),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '06_roles.csv',
        table: 'roles',
        conflict: ['code'],
        naturalKey: ['code'],
        idColIsSerial: true,
        mapper: (r) => ({
            id: toInt(r.id),
            name: toText(r.name),
            code: toText(r.code),
            description: toText(r.description),
            is_system_role: toBool(r.is_system_role),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '07_users.csv',
        table: 'users',
        conflict: ['email'],
        naturalKey: ['email'],
        idColIsSerial: true,
        mapper: (r) => ({
            id: toInt(r.id),
            name: toText(r.name),
            email: toText(r.email),
            password_hash: toText(r.password_hash) ?? 'demo-hash-not-for-prod',
            language: toText(r.language) ?? 'en',
            sso_id: toText(r.sso_id),
            mobile: toText(r.mobile),
            address: toText(r.address),
            region: toText(r.region),
            is_active: toBool(r.is_active) ?? true,
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '08_user_roles.csv',
        table: 'user_roles',
        conflict: ['user_id', 'role_id'],
        idColIsSerial: true,
        fkRemap: { user_id: 'users', role_id: 'roles' },
        mapper: (r) => ({
            id: toInt(r.id),
            user_id: toInt(r.user_id),
            role_id: toInt(r.role_id),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '09_user_regions.csv',
        table: 'user_regions',
        conflict: ['user_id', 'region'],
        idColIsSerial: true,
        fkRemap: { user_id: 'users' },
        mapper: (r) => ({
            id: toInt(r.id),
            user_id: toInt(r.user_id),
            region: toText(r.region),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '10_user_countries.csv',
        table: 'user_countries',
        conflict: ['user_id', 'country'],
        idColIsSerial: true,
        fkRemap: { user_id: 'users' },
        mapper: (r) => ({
            id: toInt(r.id),
            user_id: toInt(r.user_id),
            country: toText(r.country),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '11_user_gd_codes.csv',
        table: 'user_gd_codes',
        conflict: ['user_id', 'gd_code'],
        idColIsSerial: true,
        fkRemap: { user_id: 'users' },
        mapper: (r) => ({
            id: toInt(r.id),
            user_id: toInt(r.user_id),
            gd_code: toText(r.gd_code),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '12_gd_regioncenter.csv',
        table: 'gd_regioncenter',
        conflict: ['regioncenter_code'],
        idCol: 'regioncenter_id',
        idColIsSerial: true,
        naturalKey: ['regioncenter_code'],
        fkRemap: { created_by: 'users', updated_by: 'users' },
        mapper: (r) => ({
            regioncenter_id: toInt(r.regioncenter_id),
            regioncenter_code: toText(r.regioncenter_code),
            regioncenter_name: toText(r.regioncenter_name),
            is_active: toBool(r.is_active) ?? true,
            created_at: toTs(r.created_at),
            created_by: toInt(r.created_by),
            updated_at: toTs(r.updated_at),
            updated_by: toInt(r.updated_by),
        }),
    },
    {
        file: '13_gd_countries.csv',
        table: 'gd_countries',
        conflict: ['country_code'],
        idCol: 'country_id',
        idColIsSerial: true,
        naturalKey: ['country_code'],
        fkRemap: { created_by: 'users', updated_by: 'users' },
        mapper: (r) => ({
            country_id: toInt(r.country_id),
            country_code: toText(r.country_code),
            country_name: toText(r.country_name),
            country_iso_id: toText(r.country_iso_id),
            is_active: toBool(r.is_active) ?? true,
            created_at: toTs(r.created_at),
            created_by: toInt(r.created_by),
            updated_at: toTs(r.updated_at),
            updated_by: toInt(r.updated_by),
        }),
    },
    {
        // Migration 038 narrowed the constraint to UNIQUE(country_id) — one
        // RC per country — so we upsert on country_id alone.
        file: '14_country_rc_mapping.csv',
        table: 'country_rc_mapping',
        conflict: ['country_id'],
        idColIsSerial: true,
        fkRemap: {
            rc_id: 'gd_regioncenter',
            country_id: 'gd_countries',
            created_by: 'users',
            updated_by: 'users',
        },
        mapper: (r) => ({
            id: toInt(r.id),
            rc_id: toInt(r.rc_id),
            country_id: toInt(r.country_id),
            is_active: toBool(r.is_active) ?? true,
            created_at: toTs(r.created_at),
            created_by: toInt(r.created_by),
            updated_at: toTs(r.updated_at),
            updated_by: toInt(r.updated_by),
        }),
    },
    {
        file: '15_master_cft_data.csv',
        table: 'master_cft_data',
        conflict: ['cft_number'],
        idCol: 'cft_number',
        fkRemap: { region_id: 'regions', vehicle_model_id: 'vehicle_models' },
        preprocessRows: enrichMasterCftRows,
        mapper: (r) => ({
            cft_number: toText(r.cft_number),
            wsc_code: toText(r.wsc_code),
            kit_part_number: toText(r.kit_part_number),
            mftbc_accounting_order: toText(r.mftbc_accounting_order),
            region_id: toUuid(r.region_id),
            vehicle_model_id: toUuid(r.vehicle_model_id),
            segment_code: toText(r.segment_code),
            countries: toText(r.countries),
            parts_json: toJson(r.parts_json) ?? '[]',
            country_ids: JSON.stringify(r.country_ids ?? []),
            wsc_codes: JSON.stringify(r.wsc_codes ?? []),
            plant: toText(r.plant),
            valid_from_date: toTs(r.valid_from_date),
            country_of_origin: toText(r.country_of_origin),
            distribution_channel: toText(r.distribution_channel),
            bom_usage: toText(r.bom_usage),
            psa_code: toText(r.psa_code),
            seihin_code: toText(r.seihin_code),
            hanbai_code: toText(r.hanbai_code),
            hinmoku_code: toText(r.hinmoku_code),
            yuken_code: toText(r.yuken_code),
            material_description_id: toText(r.material_description_id),
            d2s_sync_status: toText(r.d2s_sync_status),
            d2s_synced_at: toTs(r.d2s_synced_at),
            d2s_reference: toText(r.d2s_reference),
            d2s_error_message: toText(r.d2s_error_message),
            campaign_type: toText(r.campaign_type),
            is_complete: toBool(r.is_complete),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
        batchSize: 100,
    },
    {
        file: '16_field_fixes.csv',
        table: 'field_fixes',
        conflict: ['id'],
        fkRemap: {
            region_id: 'regions',
            country_id: 'countries',
            vehicle_model_id: 'vehicle_models',
            aggregate_id: 'aggregates',
            sub_aggregate_id: 'sub_aggregates',
            created_by: 'users',
            updated_by: 'users',
            revised_by: 'users',
        },
        mapper: (r) => ({
            id: toUuid(r.id),
            name: toText(r.name),
            wsc_code: toText(r.wsc_code),
            kit_part_number: toText(r.kit_part_number),
            mftbc_accounting_order: toText(r.mftbc_accounting_order),
            campaign_type: toText(r.campaign_type),
            severity: toText(r.severity),
            status: toText(r.status),
            region_id: toUuid(r.region_id),
            country_id: toUuid(r.country_id),
            vehicle_model_id: toUuid(r.vehicle_model_id),
            aggregate_id: toUuid(r.aggregate_id),
            sub_aggregate_id: toUuid(r.sub_aggregate_id),
            pqr_trp_number: toText(r.pqr_trp_number),
            qm_release_date: toDate(r.qm_release_date),
            target_end_date: toDate(r.target_end_date),
            labor_hours: toNum(r.labor_hours),
            total_vins: toInt(r.total_vins),
            completed_vins: toInt(r.completed_vins),
            parts_not_applicable: toBool(r.parts_not_applicable) ?? false,
            version: toText(r.version),
            remarks: toText(r.remarks),
            created_by: toInt(r.created_by),
            updated_by: toInt(r.updated_by),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
            ff_qm_code_number: toText(r.ff_qm_code_number),
            target_date_overridden: toBool(r.target_date_overridden) ?? false,
            budget_allocated: toNum(r.budget_allocated),
            cft_number: toText(r.cft_number),
            cft_type: toText(r.cft_type),
            work_description: toText(r.work_description),
            work_summary: toText(r.work_summary),
            reason_for_return: toText(r.reason_for_return),
            reason_for_re_release: toText(r.reason_for_re_release),
            revised_by: toInt(r.revised_by),
            revised_date: toTs(r.revised_date),
            revision_remarks: toText(r.revision_remarks),
            // Columns below are not in every schema; importTable will drop
            // them automatically if they don't exist:
            source_of_supply: toText(r.source_of_supply),
            assigned_date: toDate(r.assigned_date),
            target_date: toDate(r.target_date),
            filing_required: toBool(r.filing_required),
            filing_date: toDate(r.filing_date),
            planned_oem_parts_cost: toNum(r.planned_oem_parts_cost),
            planned_labour_cost: toNum(r.planned_labour_cost),
            planned_services_cost: toNum(r.planned_services_cost),
            planned_non_oem_cost: toNum(r.planned_non_oem_cost),
            cs_approver_signed_off: toBool(r.cs_approver_signed_off) ?? false,
            cs_overrides: toJson(r.cs_overrides),
            gd_release_countries: toPgTextArray(r.gd_release_countries),
            gd_release_external_emails: toPgTextArray(r.gd_release_external_emails),
            vehicle_scope_category: toText(r.vehicle_scope_category),
            treatment_of_parts: toText(r.treatment_of_parts),
            vin_validation_state: toJson(r.vin_validation_state),
            manufacturer_key: toText(r.manufacturer_key),
        }),
        batchSize: 100,
    },
    {
        file: '17_field_fix_procedures.csv',
        table: 'field_fix_procedures',
        conflict: ['id'],
        mapper: (r) => ({
            id: toUuid(r.id),
            field_fix_id: toUuid(r.field_fix_id),
            step_number: toInt(r.step_number),
            description: toText(r.description),
            labor_time: toNum(r.labor_time),
            part_number: toText(r.part_number),
            primary_wsc_code: toText(r.primary_wsc_code),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '18_field_fix_vins.csv',
        table: 'field_fix_vins',
        conflict: ['field_fix_id', 'vin'],
        fkRemap: { country_id: 'countries', vin_region_id: 'regions' },
        mapper: (r) => ({
            id: toUuid(r.id),
            field_fix_id: toUuid(r.field_fix_id),
            vin: toText(r.vin),
            status: toText(r.status),
            completion_date: toTs(r.completion_date),
            dealer_code: toText(r.dealer_code),
            notes: toText(r.notes),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
            step_number: toInt(r.step_number),
            country_id: toUuid(r.country_id),
            country_code_raw: toText(r.country_code_raw),
            country_name_raw: toText(r.country_name_raw),
            resolved_wsc_code: toText(r.resolved_wsc_code),
            resolution_source: toText(r.resolution_source),
            vin_region_id: toUuid(r.vin_region_id),
            production_date: toDate(r.production_date),
            vehicle_type: toText(r.vehicle_type),
        }),
    },
    {
        file: '19_field_fix_region_releases.csv',
        table: 'field_fix_region_releases',
        conflict: ['field_fix_id', 'region_id'],
        fkRemap: { region_id: 'regions' },
        mapper: (r) => ({
            id: toUuid(r.id),
            field_fix_id: toUuid(r.field_fix_id),
            region_id: toUuid(r.region_id),
            documents_generated_at: toTs(r.documents_generated_at),
            released_to_rc_at: toTs(r.released_to_rc_at),
            released_to_cs_approver_at: toTs(r.released_to_cs_approver_at),
            cs_approver_approved_at: toTs(r.cs_approver_approved_at),
            created_at: toTs(r.created_at),
            updated_at: toTs(r.updated_at),
        }),
    },
    {
        file: '20_field_fix_approval_history.csv',
        table: 'field_fix_approval_history',
        conflict: ['id'],
        mapper: (r) => ({
            id: toUuid(r.id),
            field_fix_id: toUuid(r.field_fix_id),
            step: toInt(r.step),
            role: toText(r.role),
            action: toText(r.action),
            remarks: toText(r.remarks),
            acted_by: toText(r.acted_by),
            acted_at: toTs(r.acted_at),
            created_at: toTs(r.created_at),
        }),
    },
    {
        file: '21_sold_to_country_map.csv',
        table: 'sold_to_country_map',
        conflict: ['sold_to_code'],
        idCol: 'sold_to_code',
        fkRemap: { country_id: 'countries' },
        mapper: (r) => ({
            sold_to_code: toText(r.sold_to_code),
            country_id: toUuid(r.country_id),
            country_code: toText(r.country_code),
            country_name: toText(r.country_name),
            source: toText(r.source) ?? 'demo_d2s',
            updated_at: toTs(r.updated_at),
        }),
    },
    // NOTE: Falcon (work_orders / costs / claim_sync) and D2S
    // (parts_allocations) demo CSVs have been retired. Those tables
    // are now exclusively populated through the dedicated "FALCON CSV"
    // and "D2S CSV" tabs in the Data Management Console — see
    // FalconCsvLoader.tsx / D2sCsvLoader.tsx. The dashboard demo pack
    // continues to load everything else (sold_to_country_map, region/
    // country mapping, master_cft_data demo rows, …) untouched.
];

const CONFIG_BY_FILE = new Map(TABLE_CONFIGS.map((c) => [c.file, c]));

// ---------- sequence resync (avoid PK collisions after explicit-id inserts) ----------

const sequenceResyncTargets = [
    ['roles', 'id'],
    ['users', 'id'],
    ['user_roles', 'id'],
    ['user_regions', 'id'],
    ['user_countries', 'id'],
    ['user_gd_codes', 'id'],
    ['gd_regioncenter', 'regioncenter_id'],
    ['gd_countries', 'country_id'],
    ['country_rc_mapping', 'id'],
    ['d2s_parts_allocations', 'id'],
    ['falcon_fieldfixportal_claim_sync_stage', 'id'],
];

async function resyncSequences(client) {
    for (const [table, pk] of sequenceResyncTargets) {
        if (!(await tableExists(client, table))) continue;
        try {
            await client.query(
                `SELECT setval(pg_get_serial_sequence($1, $2),
                    COALESCE((SELECT MAX(${pk}) FROM ${table}), 0) + 1,
                    false)`,
                [table, pk]
            );
        } catch (err) {
            console.warn(`  ! could not resync sequence for ${table}.${pk}: ${err.message}`);
        }
    }
}

// ---------- main runner ----------

function defaultZipPath() {
    const candidates = [
        path.resolve(process.cwd(), 'ffp_dashboard_demo_csv_pack.zip'),
        path.resolve(__dirname, '../../ffp_dashboard_demo_csv_pack.zip'),
        path.resolve(process.env.HOME || '', 'Downloads/ffp_dashboard_demo_csv_pack.zip'),
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) return c;
    }
    return candidates[0];
}

async function importPack(zipPath, { dryRun = false } = {}) {
    if (!fs.existsSync(zipPath)) {
        throw new Error(`ZIP not found at ${zipPath}`);
    }
    console.log(`Importing demo pack: ${zipPath}`);
    const buf = fs.readFileSync(zipPath);
    const zip = new PizZip(buf);

    const loadOrderFile = zip.file('00_load_order.csv');
    if (!loadOrderFile) {
        throw new Error('00_load_order.csv not found inside ZIP');
    }
    const loadOrderRows = parseCsv(loadOrderFile.asText());
    loadOrderRows.sort((a, b) => Number(a.load_sequence) - Number(b.load_sequence));

    const client = await getClient();
    let totalRows = 0;
    const importedMasterCftNumbers = new Set();
    try {
        await client.query('BEGIN');

        for (const entry of loadOrderRows) {
            const fileName = entry.file_name;
            const config = CONFIG_BY_FILE.get(fileName);
            if (!config) {
                console.log(`  · skipping ${fileName} (documentation/validation only)`);
                continue;
            }
            const file = zip.file(fileName);
            if (!file) {
                console.warn(`  ! missing ${fileName} in ZIP, skipping`);
                continue;
            }
            const csvRows = parseCsv(file.asText());
            if (fileName === '15_master_cft_data.csv') {
                for (const row of csvRows) {
                    const cft = String(row.cft_number || '').trim();
                    if (cft) importedMasterCftNumbers.add(cft);
                }
            }
            // Allow per-config context (e.g. file name for staging tables).
            const ctx = { fileName };
            const wrappedConfig = {
                ...config,
                mapper: (r) => config.mapper(r, ctx),
            };
            const result = await importTable(client, wrappedConfig, csvRows);
            totalRows += result.rows;
            if (result.skipped) {
                console.log(`  · ${fileName.padEnd(45)} skipped (table missing)`);
            } else {
                console.log(`  ✓ ${fileName.padEnd(45)} (${result.rows} rows)`);
            }
        }

        const backfill = await backfillFieldFixPartsFromMasterCft(client, [...importedMasterCftNumbers]);
        if (backfill.parts > 0) {
            console.log(
                `  ✓ field_fix_parts backfill from CFT parts_json     (${backfill.parts} rows across ${backfill.fieldFixes} field-fixes)`
            );
        }

        console.log('Resyncing serial sequences…');
        await resyncSequences(client);

        if (dryRun) {
            console.log('DRY RUN: rolling back transaction');
            await client.query('ROLLBACK');
        } else {
            await client.query('COMMIT');
        }
        console.log(`\nImport complete — ${totalRows} rows processed across ${loadOrderRows.length} files.`);
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const rawArgs = process.argv.slice(2);
    const dryRun = rawArgs.includes('--dry-run');
    const positional = rawArgs.filter((a) => !a.startsWith('--'));
    const zipPath = positional[0] ? path.resolve(positional[0]) : defaultZipPath();

    importPack(zipPath, { dryRun })
        .then(() => process.exit(0))
        .catch((err) => {
            console.error('\n✗ Import failed:', err);
            process.exit(1);
        });
}

export { importPack, parseCsv, toPgTextArray };
