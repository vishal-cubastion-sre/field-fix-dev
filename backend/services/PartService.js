import { query } from '../config/database.js';
import { PartModel } from '../models/PartModel.js';
import { MasterCftModel } from '../models/MasterCftModel.js';

function trimStr(v) {
  if (v == null) return '';
  return String(v).trim();
}

function pickFirstDescription(...candidates) {
  for (const c of candidates) {
    const t = trimStr(c);
    if (t) return t;
  }
  return '';
}

function safeParsePartsJson(partsJson) {
  if (!partsJson) return [];
  if (Array.isArray(partsJson)) return partsJson;
  if (typeof partsJson === 'string') {
    try {
      const parsed = JSON.parse(partsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function collectMaterialDescriptionIds(masterRow, partsArr) {
  const ids = [];
  const add = (v) => {
    if (v == null || v === '') return;
    const n = Number(v);
    if (!Number.isNaN(n) && n > 0) ids.push(n);
  };
  add(masterRow.material_description_id);
  for (const part of partsArr) {
    add(part.materialDescriptionId);
    add(part.material_description_id);
    for (const child of part.childParts || []) {
      add(child.materialDescriptionId);
      add(child.material_description_id);
    }
  }
  return [...new Set(ids)];
}

/**
 * part_number -> kit/child description from master_cft_data.parts_json + material_descriptions
 * (covers rows saved with only materialDescriptionId or empty descriptionEN).
 */
async function buildPartNumberDescriptionLookup(masterRow) {
  const partsArr = safeParsePartsJson(masterRow.parts_json);
  const idList = collectMaterialDescriptionIds(masterRow, partsArr);
  const matById = new Map();
  if (idList.length > 0) {
    const res = await query(
      'SELECT id, description_en, description_ja FROM material_descriptions WHERE id = ANY($1::int[])',
      [idList]
    );
    for (const row of res.rows || []) {
      matById.set(Number(row.id), row);
    }
  }

  const cftMat =
    masterRow.material_description_id != null
      ? matById.get(Number(masterRow.material_description_id))
      : null;

  const map = new Map();
  const norm = (pn) => trimStr(pn).toUpperCase();

  for (const part of partsArr) {
    const kitPn = part.kitPartNumber || part.kit_part_number || '';
    const kitMatId = part.materialDescriptionId ?? part.material_description_id;
    const kitMat = kitMatId != null ? matById.get(Number(kitMatId)) : null;
    const kitDescEn = pickFirstDescription(
      part.descriptionEN,
      part.description_en,
      kitMat?.description_en,
      cftMat?.description_en,
    );
    const kitDescJa = pickFirstDescription(
      part.descriptionJAP,
      part.description_jap,
      kitMat?.description_ja,
      cftMat?.description_ja
    );
    const k = norm(kitPn);
    if (k && (kitDescEn || kitDescJa)) map.set(k, { en: kitDescEn, ja: kitDescJa });

    for (const child of part.childParts || []) {
      const cp = child.partNumber || child.part_number || '';
      const childMatId = child.materialDescriptionId ?? child.material_description_id;
      const childMat = childMatId != null ? matById.get(Number(childMatId)) : null;
      const cdEn = pickFirstDescription(
        child.description,
        child.description_en,
        child.descriptionEN,
        childMat?.description_en,
      );
      const cdJa = pickFirstDescription(
        child.descriptionJAP,
        child.description_jap,
        childMat?.description_ja
      );
      const ck = norm(cp);
      if (ck && (cdEn || cdJa)) map.set(ck, { en: cdEn, ja: cdJa });
    }
  }
  return map;
}

function enrichPartsRows(parts, descByPartNumber) {
  if (!parts.length || descByPartNumber.size === 0) return parts;
  return parts.map((row) => {
    const key = trimStr(row.part_number).toUpperCase();
    if (!key) return row;
    const enriched = descByPartNumber.get(key);
    if (!enriched) return row;

    const next = { ...row };
    const currentEn = trimStr(row.description);
    const currentJa = trimStr(row.description_jap);

    if (!currentEn && trimStr(enriched.en)) next.description = enriched.en;
    if (!currentJa && trimStr(enriched.ja)) next.description_jap = enriched.ja;
    return next;
  });
}

export class PartService {
  static async getPartsByFieldFixId(fieldFixId) {
    const parts = await PartModel.findByFieldFixId(fieldFixId);
    if (!parts.length) return parts;

    const ffRes = await query('SELECT cft_number FROM field_fixes WHERE id = $1', [fieldFixId]);
    const cftNumber = trimStr(ffRes.rows[0]?.cft_number);
    if (!cftNumber) return parts;

    const master = await MasterCftModel.findByCftNumber(cftNumber);
    if (!master) return parts;

    try {
      const lookup = await buildPartNumberDescriptionLookup(master);
      return enrichPartsRows(parts, lookup);
    } catch {
      return parts;
    }
  }

  static async createPart(data) {
    return await PartModel.create(data);
  }

  static async createPartsBulk(fieldFixId, parts) {
    if (!parts || !Array.isArray(parts) || parts.length === 0) {
      throw new Error('Parts array is required');
    }

    const partsWithFieldFixId = parts.map(part => ({
      ...part,
      field_fix_id: fieldFixId
    }));

    return await PartModel.createBulk(partsWithFieldFixId);
  }

  static async updatePart(id, data) {
    const updated = await PartModel.update(id, data);
    if (!updated) {
      throw new Error('Part not found');
    }
    return updated;
  }

  static async deletePart(id) {
    const deleted = await PartModel.delete(id);
    if (!deleted) {
      throw new Error('Part not found');
    }
    return deleted;
  }
}

