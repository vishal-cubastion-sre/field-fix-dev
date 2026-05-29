import "dotenv/config";
import XLSX from "xlsx";
import path from "path";
import { fileURLToPath } from "url";
import { getClient } from "../config/database.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const norm = (v) =>
    String(v ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ");

async function pickConstraintByCols(client, tableName, preferredColSets) {
    // Hardcoded fallback for known constraints to avoid introspection errors
    if (tableName === 'material_descriptions') return 'material_descriptions_unique_desc_code';
    if (tableName === 'seihin_codes') return 'seihin_codes_model_unique';
    if (tableName === 'hanbai_codes') return 'hanbai_codes_model_unique';

    return null;
}

function makeGetter(row) {
    const map = new Map();
    for (const k of Object.keys(row)) map.set(norm(k), k);

    return (...keys) => {
        for (const k of keys) {
            const nk = norm(k);
            if (map.has(nk)) return row[map.get(nk)];

            // fuzzy: "hinmoku code description" should match even if spacing differs
            for (const existing of map.keys()) {
                if (existing.includes(nk) || nk.includes(existing)) {
                    return row[map.get(existing)];
                }
            }
        }
        return null;
    };
}

function sheetToJson(workbook, sheetName) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) return [];

    const data = XLSX.utils.sheet_to_json(sheet, {
        defval: null, // keep empty cells as null
        raw: false,
    });

    return Array.isArray(data) ? data : [];
}

/** First two digits of seihin/hanbai code → canonical model_code (see migration 059). */
const SEGMENT_PREFIX_TO_MODEL_CODE = {
    "22": "HDT",
    "24": "MDT",
    "26": "LDT",
    "32": "HDB",
    "34": "MDB",
    "33": "LDB",
};

function segmentPrefixFromProductCode(code) {
    const s = String(code ?? "").trim();
    if (s.length < 2) return null;
    const prefix = s.slice(0, 2);
    return /^\d{2}$/.test(prefix) ? prefix : null;
}

async function getCanonicalVehicleModelId(client, cache, modelCode) {
    if (cache.has(modelCode)) return cache.get(modelCode);
    const r = await client.query(
        "SELECT id FROM vehicle_models WHERE model_code = $1",
        [modelCode]
    );
    const id = r.rows[0]?.id ?? null;
    cache.set(modelCode, id);
    return id;
}

async function importData() {
    const filePath = path.join(
        __dirname,
        "../documents/Mapping Sheet - Field fix creation.xlsx"
    );
    console.log(`Reading file: ${filePath}`);

    // Check if file exists
    try {
        const fs = await import("fs");
        if (!fs.existsSync(filePath)) {
            throw new Error(`Mapping sheet file not found at: ${filePath}`);
        }
    } catch (e) {
        throw new Error(`Error checking mapping sheet: ${e.message}`);
    }

    const workbook = XLSX.readFile(filePath);
    console.log("Sheets found:", workbook.SheetNames.join(", "));

    const client = await getClient();

    try {
        await client.query("BEGIN");

        // -----------------------------
        // 1) Hinmoku code -> material_descriptions
        // Sheet headers:
        // Language Key | Hinmoku code | Hinmoku code Description
        // -----------------------------
        const hinmokuSheetName = workbook.SheetNames.find((n) =>
            norm(n).includes("hinmoku")
        );

        if (hinmokuSheetName) {
            console.log(`Importing Material Descriptions from "${hinmokuSheetName}"...`);
            const rows = sheetToJson(workbook, hinmokuSheetName);

            console.log(`Rows read from sheet: ${rows.length}`);
            if (rows[0]) console.log("Detected headers:", Object.keys(rows[0]));

            // build per-code EN/JA descriptions
            const byCode = new Map();

            for (const row of rows) {
                const get = makeGetter(row);

                const lang = String(get("Language Key") ?? "").trim().toUpperCase();
                const codeRaw = get("Hinmoku code", "Hinmoku Code");
                const descRaw = get(
                    "Hinmoku code Description",
                    "Hinmoku Code Description",
                    "Description"
                );

                const code = String(codeRaw ?? "").trim();
                const desc = String(descRaw ?? "").trim();

                if (!code || !desc) continue;

                const curr = byCode.get(code) || { code, en: null, ja: null };
                if (lang === "JA") curr.ja = desc;
                else if (lang === "EN") curr.en = desc;
                else curr.en = curr.en ?? desc;

                byCode.set(code, curr);
            }

            const payload = Array.from(byCode.values()).map((x) => ({
                hinmoku_code: x.code,
                description_en: (x.en || x.ja || "").trim(),
                description_ja: (x.ja || x.en || "").trim(),
            }));

            const BATCH = 500;
            let inserted = 0;

            for (let i = 0; i < payload.length; i += BATCH) {
                const batch = payload.slice(i, i + BATCH);

                const valuesSql = [];
                const params = [];

                batch.forEach((r, idx) => {
                    const base = idx * 3;
                    valuesSql.push(`($${base + 1}, $${base + 2}, $${base + 3})`);
                    params.push(r.description_en, r.description_ja, r.hinmoku_code);
                });

                await client.query(
                    `
          INSERT INTO material_descriptions (description_en, description_ja, hinmoku_code)
          VALUES ${valuesSql.join(", ")}
          ON CONFLICT (description_en, hinmoku_code) DO UPDATE
            SET description_ja = EXCLUDED.description_ja
          `,
                    params
                );

                inserted += batch.length;
            }

            console.log(`Imported/Upserted ${inserted} hinmoku/material descriptions (unique codes).`);
        } else {
            console.warn("Hinmoku code sheet not found.");
        }

        // -----------------------------
        // 2) Seihin Code -> seihin_codes (canonical vehicle_models only: HDT…LDB via code prefix)
        // Sheet headers:
        // Seihin Code | Language Key | Description
        // -----------------------------
        const seihinSheetName = workbook.SheetNames.find((n) =>
            norm(n).includes("seihin")
        );

        if (seihinSheetName) {
            console.log(`Importing Seihin Codes from "${seihinSheetName}"...`);
            const rows = sheetToJson(workbook, seihinSheetName);

            console.log(`Rows read from sheet: ${rows.length}`);
            if (rows[0]) console.log("Detected headers:", Object.keys(rows[0]));

            const seihinPairs = [];
            for (const row of rows) {
                const get = makeGetter(row);
                const lang = String(get("Language Key") ?? "").trim().toUpperCase();
                if (lang && lang !== "EN") continue;

                const seihinCode = String(get("Seihin Code") ?? "").trim();
                if (!seihinCode) continue;
                seihinPairs.push({ seihinCode, rawRow: row });
            }

            // First EN row per segment prefix wins (stable mapping to six models)
            const firstBySegment = new Map();
            for (const item of seihinPairs) {
                const prefix = segmentPrefixFromProductCode(item.seihinCode);
                if (!prefix || !SEGMENT_PREFIX_TO_MODEL_CODE[prefix]) continue;
                if (!firstBySegment.has(prefix)) firstBySegment.set(prefix, item);
            }

            const vmIdCache = new Map();
            let count = 0;

            for (const [, { seihinCode, rawRow }] of firstBySegment) {
                const prefix = segmentPrefixFromProductCode(seihinCode);
                const modelCode = prefix ? SEGMENT_PREFIX_TO_MODEL_CODE[prefix] : null;
                if (!modelCode) continue;

                const vmId = await getCanonicalVehicleModelId(client, vmIdCache, modelCode);
                if (!vmId) {
                    console.warn(
                        `Skipping seihin: no vehicle_models row for model_code=${modelCode}`
                    );
                    continue;
                }

                await client.query(
                    `
          INSERT INTO seihin_codes (vehicle_model_id, seihin_code, additional_metadata)
          VALUES ($1, $2, $3)
          ON CONFLICT (vehicle_model_id) DO UPDATE
            SET seihin_code = EXCLUDED.seihin_code,
                additional_metadata = EXCLUDED.additional_metadata
          `,
                    [vmId, seihinCode, JSON.stringify(rawRow)]
                );

                count++;
            }

            console.log(`Imported/Upserted ${count} seihin codes (one per segment model).`);
        } else {
            console.warn("Seihin Code sheet not found.");
        }

        // -----------------------------
        // 3) Hanbai Code -> hanbai_codes (same segment → canonical model)
        // Sheet headers:
        // Hanbai Code | Language Key | Description
        // -----------------------------
        const hanbaiSheetName = workbook.SheetNames.find((n) =>
            norm(n).includes("hanbai")
        );

        if (hanbaiSheetName) {
            console.log(`Importing Hanbai Codes from "${hanbaiSheetName}"...`);
            const rows = sheetToJson(workbook, hanbaiSheetName);

            console.log(`Rows read from sheet: ${rows.length}`);
            if (rows[0]) console.log("Detected headers:", Object.keys(rows[0]));

            const hanbaiPairs = [];
            for (const row of rows) {
                const get = makeGetter(row);
                const lang = String(get("Language Key") ?? "").trim().toUpperCase();
                if (lang && lang !== "EN") continue;

                const hanbaiCode = String(get("Hanbai Code") ?? "").trim();
                if (!hanbaiCode) continue;

                hanbaiPairs.push({ hanbaiCode });
            }

            const firstHanbaiBySegment = new Map();
            for (const item of hanbaiPairs) {
                const prefix = segmentPrefixFromProductCode(item.hanbaiCode);
                if (!prefix || !SEGMENT_PREFIX_TO_MODEL_CODE[prefix]) continue;
                if (!firstHanbaiBySegment.has(prefix))
                    firstHanbaiBySegment.set(prefix, item);
            }

            const vmIdCache = new Map();
            let count = 0;

            for (const [, { hanbaiCode }] of firstHanbaiBySegment) {
                const prefix = segmentPrefixFromProductCode(hanbaiCode);
                const modelCode = prefix ? SEGMENT_PREFIX_TO_MODEL_CODE[prefix] : null;
                if (!modelCode) continue;

                const vmId = await getCanonicalVehicleModelId(client, vmIdCache, modelCode);
                if (!vmId) {
                    console.warn(
                        `Skipping hanbai: no vehicle_models row for model_code=${modelCode}`
                    );
                    continue;
                }

                await client.query(
                    `
          INSERT INTO hanbai_codes (vehicle_model_id, hanbai_code)
          VALUES ($1, $2)
          ON CONFLICT (vehicle_model_id) DO UPDATE
            SET hanbai_code = EXCLUDED.hanbai_code
          `,
                    [vmId, hanbaiCode]
                );

                count++;
            }

            console.log(`Imported/Upserted ${count} hanbai codes (one per segment model).`);
        } else {
            console.warn("Hanbai Code sheet not found.");
        }

        await client.query("COMMIT");
        console.log("Import completed successfully.");
    } catch (e) {
        await client.query("ROLLBACK");
        console.error("Error during import:", e);
    } finally {
        client.release();
    }
}

// run directly
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    importData();
}

export { importData };
