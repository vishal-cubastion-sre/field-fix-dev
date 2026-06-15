import { query } from '../config/database.js';
import { FieldFixModel } from './FieldFixModel.js';
import { sanitizeSearchFilters, sanitizeSearchText } from '../utils/searchFilters.js';

function likePattern(q) {
  return `%${String(q || '').trim()}%`;
}

/** Parse comma-separated or legacy single UUID filter values. */
export function parseUuidIdList(filters, pluralKey, singularKey) {
  const raw = filters?.[pluralKey];
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (Array.isArray(raw)) {
    return raw.map((s) => String(s || '').trim()).filter(Boolean);
  }
  const single = filters?.[singularKey];
  if (single != null && String(single).trim() !== '') {
    return [String(single).trim()];
  }
  return [];
}

function bindListFilter(add, sql, values) {
  if (!values?.length) return;
  if (values.length === 1) {
    add(sql.single, values[0]);
  } else {
    add(sql.multi, values);
  }
}

/** Field-fix list: match header region or any VIN effective region. */
export function applyFieldFixRegionFilter(add, regionIds) {
  bindListFilter(
    add,
    {
      single: `(
        ff.region_id = $X::uuid
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND COALESCE(fv.vin_region_id, c_vin.region_id) = $X::uuid
        )
      )`,
      multi: `(
        ff.region_id = ANY($X::uuid[])
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND COALESCE(fv.vin_region_id, c_vin.region_id) = ANY($X::uuid[])
        )
      )`,
    },
    regionIds,
  );
}

/** Field-fix list: match header country or any VIN effective country. */
export function applyFieldFixCountryFilter(add, countryIds) {
  bindListFilter(
    add,
    {
      single: `(
        ff.country_id = $X::uuid
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          WHERE fv.field_fix_id = ff.id
            AND COALESCE(fv.country_id, vm_vin.country_id, ff.country_id) = $X::uuid
        )
      )`,
      multi: `(
        ff.country_id = ANY($X::uuid[])
        OR EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          WHERE fv.field_fix_id = ff.id
            AND COALESCE(fv.country_id, vm_vin.country_id, ff.country_id) = ANY($X::uuid[])
        )
      )`,
    },
    countryIds,
  );
}

/** VIN-level search: effective region on the VIN row. */
export function applyVinRegionFilter(add, regionIds) {
  bindListFilter(
    add,
    {
      single: `COALESCE(fv.vin_region_id, c.region_id) = $X::uuid`,
      multi: `COALESCE(fv.vin_region_id, c.region_id) = ANY($X::uuid[])`,
    },
    regionIds,
  );
}

/** VIN-level search: effective country on the VIN row. */
export function applyVinCountryFilter(add, countryIds) {
  bindListFilter(
    add,
    {
      single: `COALESCE(fv.country_id, vm.country_id, ff.country_id) = $X::uuid`,
      multi: `COALESCE(fv.country_id, vm.country_id, ff.country_id) = ANY($X::uuid[])`,
    },
    countryIds,
  );
}

function normalizeScope(scope) {
  const s = String(scope || 'all').trim().toLowerCase();
  if (!s) return 'all';
  if (['all', 'title', 'part_number', 'vin', 'accounting_order', 'wsc'].includes(s)) return s;
  return 'all';
}

/**
 * Build visibility SQL for field_fixes `ff` alias.
 * Returns `{ sql, params }` where sql is a `(...)` expression.
 */
export function buildVisibilitySql({ user, rcRegionIds = null, gdCountryLabels = null } = {}) {
  // RC visibility: field fixes touching WSC regions released to RC scope.
  if (Array.isArray(rcRegionIds)) {
    if (rcRegionIds.length === 0) return { sql: '(FALSE)', params: [] };
    const inner = FieldFixModel._fieldFixIdsTouchingRcRegionsSql();
    return { sql: `(ff.id IN (${inner}))`, params: [rcRegionIds] };
  }

  // GD visibility: same rule as FieldFixModel.findAllAccessibleToGdCountries.
  if (Array.isArray(gdCountryLabels)) {
    const labels = gdCountryLabels
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    if (labels.length === 0) return { sql: '(FALSE)', params: [] };
    return {
      sql: `(
        ff.status IN ('pending_gd', 'released')
        AND EXISTS (
          SELECT 1 FROM field_fix_vins fv
          LEFT JOIN vins vm2 ON UPPER(TRIM(vm2.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm2.country_id)
          WHERE fv.field_fix_id = ff.id
          AND (
            LOWER(TRIM(COALESCE(c.name, ''))) = ANY($1::text[])
            OR LOWER(TRIM(COALESCE(c.code, ''))) = ANY($1::text[])
            OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) = ANY($1::text[])
            OR LOWER(TRIM(COALESCE(fv.country_code_raw, ''))) = ANY($1::text[])
          )
        )
        AND (
          ff.gd_release_countries IS NULL
          OR cardinality(ff.gd_release_countries) = 0
          OR EXISTS (
            SELECT 1 FROM unnest(ff.gd_release_countries) AS g(rel)
            WHERE LOWER(TRIM(rel)) = ANY($1::text[])
          )
        )
      )`,
      params: [labels],
    };
  }

  // Default: no restriction.
  return { sql: '(TRUE)', params: [] };
}

/** Reports Gallery + shared filter sheet: optional predicates on `ff` / `fv`. */
function applyReportsGalleryFilters(add, filters, { vinLevel = false, clauses = null } = {}) {
  if (filters?.field_fix_id) {
    add(vinLevel ? `ff.id = $X::uuid` : `ff.id = $X::uuid`, String(filters.field_fix_id));
  }
  if (filters?.cft_number) {
    const cft = String(filters.cft_number).trim();
    add(
      `(ff.cft_number = $X OR ff.ff_qm_code_number = $X)`,
      cft,
    );
  }
  if (filters?.wsc_code) {
    const wsc = String(filters.wsc_code).trim();
    if (vinLevel) {
      add(
        `(COALESCE(fv.resolved_wsc_code, ff.wsc_code) = $X
          OR ff.wsc_code = $X
          OR ff.wsc_code LIKE $X || ',%'
          OR ff.wsc_code LIKE '%,' || $X
          OR ff.wsc_code LIKE '%,' || $X || ',%')`,
        wsc,
      );
    } else {
      add(
        `(ff.wsc_code = $X
          OR ff.wsc_code LIKE $X || ',%'
          OR ff.wsc_code LIKE '%,' || $X
          OR ff.wsc_code LIKE '%,' || $X || ',%'
          OR EXISTS (
            SELECT 1 FROM field_fix_vins fv_wsc
            WHERE fv_wsc.field_fix_id = ff.id AND fv_wsc.resolved_wsc_code = $X
          ))`,
        wsc,
      );
    }
  }
  if (filters?.completion_status) {
    const label = String(filters.completion_status).trim();
    if (vinLevel) {
      if (label === 'On Hold') {
        if (clauses) clauses.push('FALSE');
      } else if (label === 'Completed') {
        add(`fv.status = $X`, 'completed');
      } else if (label === 'In Progress') {
        add(`fv.status IN ($X::text[])`, ['pending', 'in_progress']);
      }
    } else if (label === 'On Hold') {
      add(`ff.status ~* $X`, 'hold');
    } else if (label === 'Completed') {
      add(`ff.status ~* $X`, 'released|completed|archived');
    } else if (label === 'In Progress') {
      add(`ff.status ~* $X`, 'pending|draft|returned|in_progress');
    }
  }
  if (vinLevel) {
    if (filters?.completion_date_from) {
      add(`fv.completion_date >= $X::timestamptz`, String(filters.completion_date_from));
    }
    if (filters?.completion_date_to) {
      add(`fv.completion_date <= $X::timestamptz`, `${String(filters.completion_date_to)}T23:59:59`);
    }
  }
}

export class SearchModel {
  static async quickSearch({
    q,
    scope = 'all',
    limit = 5,
    rcRegionIds = null,
    gdCountryLabels = null,
  }) {
    const queryText = sanitizeSearchText(q);
    if (!queryText) {
      return { totalByScope: {}, results: [] };
    }

    const s = normalizeScope(scope);
    const lim = Number.isFinite(Number(limit)) ? Math.max(1, Math.min(20, Number(limit))) : 5;

    const vis = buildVisibilitySql({ user: null, rcRegionIds, gdCountryLabels });
    const visParams = vis.params || [];
    const visSqlTotal = visParams.length ? vis.sql.replace(/\$1(?!\d)/g, '$2') : vis.sql;
    const visSqlRows = visParams.length ? vis.sql.replace(/\$1(?!\d)/g, '$3') : vis.sql;

    // Parameter numbering: we keep each query isolated so $1 is always the query pattern.
    const pat = likePattern(queryText);

    const scopesToRun = s === 'all' ? ['title', 'part_number', 'vin', 'accounting_order', 'wsc'] : [s];

    const totalByScope = {};
    const results = [];
    const seen = new Set();

    for (const sc of scopesToRun) {
      let totalSql = '';
      let rowsSql = '';
      let params = [];

      if (sc === 'title') {
        totalSql = `SELECT COUNT(DISTINCT ff.id)::int AS c FROM field_fixes ff WHERE ${visSqlTotal} AND ff.name ILIKE $1`;
        rowsSql = `
          SELECT DISTINCT ff.id, ff.wsc_code, ff.name, ff.campaign_type, ff.status
          FROM field_fixes ff
          WHERE ${visSqlRows} AND ff.name ILIKE $1
          ORDER BY ff.updated_at DESC
          LIMIT $2
        `;
        params = [pat, lim, ...visParams];
      } else if (sc === 'accounting_order') {
        totalSql = `SELECT COUNT(DISTINCT ff.id)::int AS c FROM field_fixes ff WHERE ${visSqlTotal} AND ff.mftbc_accounting_order ILIKE $1`;
        rowsSql = `
          SELECT DISTINCT ff.id, ff.wsc_code, ff.name, ff.campaign_type, ff.status
          FROM field_fixes ff
          WHERE ${visSqlRows} AND ff.mftbc_accounting_order ILIKE $1
          ORDER BY ff.updated_at DESC
          LIMIT $2
        `;
        params = [pat, lim, ...visParams];
      } else if (sc === 'part_number') {
        totalSql = `
          SELECT COUNT(DISTINCT ff.id)::int AS c
          FROM field_fixes ff
          LEFT JOIN field_fix_parts fp ON fp.field_fix_id = ff.id
          WHERE ${visSqlTotal}
            AND (fp.part_number ILIKE $1 OR ff.kit_part_number ILIKE $1)
        `;
        rowsSql = `
          SELECT DISTINCT ff.id, ff.wsc_code, ff.name, ff.campaign_type, ff.status
          FROM field_fixes ff
          LEFT JOIN field_fix_parts fp ON fp.field_fix_id = ff.id
          WHERE ${visSqlRows}
            AND (fp.part_number ILIKE $1 OR ff.kit_part_number ILIKE $1)
          ORDER BY ff.updated_at DESC
          LIMIT $2
        `;
        params = [pat, lim, ...visParams];
      } else if (sc === 'vin') {
        totalSql = `
          SELECT COUNT(DISTINCT ff.id)::int AS c
          FROM field_fixes ff
          JOIN field_fix_vins fv ON fv.field_fix_id = ff.id
          WHERE ${visSqlTotal} AND fv.vin ILIKE $1
        `;
        rowsSql = `
          SELECT DISTINCT ff.id, ff.wsc_code, ff.name, ff.campaign_type, ff.status
          FROM field_fixes ff
          JOIN field_fix_vins fv ON fv.field_fix_id = ff.id
          WHERE ${visSqlRows} AND fv.vin ILIKE $1
          ORDER BY ff.updated_at DESC
          LIMIT $2
        `;
        params = [pat, lim, ...visParams];
      } else if (sc === 'wsc') {
        totalSql = `
          SELECT COUNT(DISTINCT ff.id)::int AS c
          FROM field_fixes ff
          LEFT JOIN field_fix_vins fv ON fv.field_fix_id = ff.id
          WHERE ${visSqlTotal} AND (ff.wsc_code ILIKE $1 OR fv.resolved_wsc_code ILIKE $1)
        `;
        rowsSql = `
          SELECT DISTINCT ff.id, ff.wsc_code, ff.name, ff.campaign_type, ff.status
          FROM field_fixes ff
          LEFT JOIN field_fix_vins fv ON fv.field_fix_id = ff.id
          WHERE ${visSqlRows} AND (ff.wsc_code ILIKE $1 OR fv.resolved_wsc_code ILIKE $1)
          ORDER BY ff.updated_at DESC
          LIMIT $2
        `;
        params = [pat, lim, ...visParams];
      }

      const totalRes = await query(totalSql, [pat, ...visParams]);
      const count = totalRes.rows?.[0]?.c ?? 0;
      totalByScope[sc] = count;

      const rowsRes = await query(rowsSql, params);
      const rows = rowsRes.rows || [];

      for (const r of rows) {
        if (seen.has(r.id)) continue;
        seen.add(r.id);

        const wscRes = await query(
          `SELECT ARRAY_AGG(DISTINCT fv.resolved_wsc_code) FILTER (WHERE fv.resolved_wsc_code IS NOT NULL) AS wsc_codes
           FROM field_fix_vins fv
           WHERE fv.field_fix_id = $1`,
          [r.id],
        );

        results.push({
          fieldFixId: r.id,
          ffCode: r.wsc_code || null,
          title: r.name || null,
          campaignType: r.campaign_type || null,
          status: r.status || null,
          wscCodes: (wscRes.rows?.[0]?.wsc_codes || []).slice(0, 4),
          match: { field: sc },
        });
      }
    }

    return { totalByScope, results };
  }

  static async searchFieldFixes({
    q,
    scope = 'all',
    page = 1,
    pageSize = 10,
    filters: rawFilters = {},
    rcRegionIds = null,
    gdCountryLabels = null,
  }) {
    const filters = sanitizeSearchFilters(rawFilters);
    const queryText = sanitizeSearchText(q);
    const s = normalizeScope(scope);
    const p = Number.isFinite(Number(page)) ? Math.max(1, Number(page)) : 1;
    const ps = Number.isFinite(Number(pageSize)) ? Math.max(1, Math.min(1000, Number(pageSize))) : 10;
    const offset = (p - 1) * ps;

    const vis = buildVisibilitySql({ user: null, rcRegionIds, gdCountryLabels });
    const visParams = vis.params || [];

    const clauses = [];
    const params = [];
    let pc = 1;

    const add = (sql, value) => {
      clauses.push(sql.replace(/\$X/g, `$${pc}`));
      params.push(value);
      pc += 1;
    };

    // Visibility (may use $1 from buildVisibilitySql)
    // Replace $1 with current param index if needed.
    const visSql = visParams.length
      ? vis.sql.replace(/\$1(?!\d)/g, `$${pc}`)
      : vis.sql;
    clauses.push(visSql);
    for (const v of visParams) {
      params.push(v);
      pc += 1;
    }

    if (queryText) {
      const pat = likePattern(queryText);
      if (s === 'title') {
        add(`ff.name ILIKE $X`, pat);
      } else if (s === 'accounting_order') {
        add(`ff.mftbc_accounting_order ILIKE $X`, pat);
      } else if (s === 'part_number') {
        add(
          `(ff.kit_part_number ILIKE $X OR EXISTS (SELECT 1 FROM field_fix_parts fp WHERE fp.field_fix_id = ff.id AND fp.part_number ILIKE $X))`,
          pat,
        );
      } else if (s === 'vin') {
        add(`EXISTS (SELECT 1 FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id AND fv.vin ILIKE $X)`, pat);
      } else if (s === 'wsc') {
        add(
          `(ff.wsc_code ILIKE $X OR EXISTS (SELECT 1 FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id AND fv.resolved_wsc_code ILIKE $X))`,
          pat,
        );
      } else {
        // all
        add(
          `(
            ff.name ILIKE $X
            OR ff.wsc_code ILIKE $X
            OR ff.mftbc_accounting_order ILIKE $X
            OR ff.kit_part_number ILIKE $X
            OR EXISTS (SELECT 1 FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id AND (fv.vin ILIKE $X OR fv.resolved_wsc_code ILIKE $X))
            OR EXISTS (SELECT 1 FROM field_fix_parts fp WHERE fp.field_fix_id = ff.id AND fp.part_number ILIKE $X)
          )`,
          pat,
        );
      }
    }

    // Optional filters (subset; page will manage UI-level filters)
    if (filters?.status) {
      const statusList = String(filters.status)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (statusList.length === 1) {
        add(`ff.status = $X`, statusList[0]);
      } else if (statusList.length > 1) {
        add(`ff.status = ANY($X::text[])`, statusList);
      }
    }
    if (filters?.type) {
      const typeList = String(filters.type)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (typeList.length === 1) {
        add(`ff.campaign_type = $X`, typeList[0]);
      } else if (typeList.length > 1) {
        add(`ff.campaign_type = ANY($X::text[])`, typeList);
      }
    }
    applyFieldFixRegionFilter(add, parseUuidIdList(filters, 'region_ids', 'region_id'));
    applyFieldFixCountryFilter(add, parseUuidIdList(filters, 'country_ids', 'country_id'));
    if (filters?.vehicle_model_id) add(`ff.vehicle_model_id = $X::uuid`, String(filters.vehicle_model_id));
    if (filters?.release_date_from) add(`ff.qm_release_date >= $X::date`, String(filters.release_date_from));
    if (filters?.release_date_to) add(`ff.qm_release_date <= $X::date`, String(filters.release_date_to));
    if (filters?.end_date_from) add(`ff.target_end_date >= $X::date`, String(filters.end_date_from));
    if (filters?.end_date_to) add(`ff.target_end_date <= $X::date`, String(filters.end_date_to));
    applyReportsGalleryFilters(add, filters, { vinLevel: false, clauses });

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

    const totalRes = await query(
      `SELECT COUNT(*)::int AS c FROM field_fixes ff ${where}`,
      params,
    );
    const total = totalRes.rows?.[0]?.c ?? 0;

    const rowsRes = await query(
      `
      WITH page_ids AS MATERIALIZED (
        SELECT ff.id, ff.updated_at
        FROM field_fixes ff
        ${where}
        ORDER BY ff.updated_at DESC
        LIMIT $${pc} OFFSET $${pc + 1}
      )
      SELECT
        ff.id,
        ff.wsc_code,
        ff.name,
        ff.campaign_type,
        ff.status,
        ff.qm_release_date,
        ff.target_end_date,
        ff.mftbc_accounting_order,
        ff.cft_number,
        ff.ff_qm_code_number,
        ff.region_id,
        ff.country_id,
        ff.vehicle_model_id,
        COALESCE(ff.total_vins, 0)::int AS total_vins,
        COALESCE(ff.completed_vins, 0)::int AS completed_vins,
        COALESCE(vin_regions.region_name, r.name) AS region_name,
        c.name AS country_name,
        vm.name AS vehicle_model_name,
        (SELECT ARRAY_AGG(DISTINCT fv.resolved_wsc_code) FILTER (WHERE fv.resolved_wsc_code IS NOT NULL)
         FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id) AS wsc_codes,
        (SELECT ARRAY_AGG(DISTINCT fv.vin) FILTER (WHERE fv.vin IS NOT NULL)
         FROM field_fix_vins fv WHERE fv.field_fix_id = ff.id) AS vins,
        (SELECT ARRAY_AGG(DISTINCT COALESCE(c2.name, fv.country_name_raw))
           FILTER (WHERE COALESCE(c2.name, fv.country_name_raw) IS NOT NULL AND COALESCE(c2.name, fv.country_name_raw) <> '')
         FROM field_fix_vins fv
         LEFT JOIN countries c2 ON c2.id = fv.country_id
         WHERE fv.field_fix_id = ff.id) AS vin_countries,
        (SELECT ARRAY_AGG(DISTINCT reg_eff.name) FILTER (WHERE reg_eff.name IS NOT NULL)
         FROM field_fix_vins fv
         LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
         LEFT JOIN countries c2 ON c2.id = COALESCE(fv.country_id, vm_vin.country_id)
         LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c2.region_id)
         WHERE fv.field_fix_id = ff.id) AS vin_regions,
        (SELECT ARRAY_AGG(DISTINCT fp.part_number) FILTER (WHERE fp.part_number IS NOT NULL)
         FROM field_fix_parts fp WHERE fp.field_fix_id = ff.id) AS part_numbers
      FROM page_ids p
      JOIN field_fixes ff ON ff.id = p.id
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      LEFT JOIN LATERAL (
        SELECT STRING_AGG(region_name, ', ' ORDER BY region_name) AS region_name
        FROM (
          SELECT DISTINCT TRIM(reg_eff.name) AS region_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c_vin.region_id)
          WHERE fv.field_fix_id = ff.id
            AND TRIM(reg_eff.name) IS NOT NULL
            AND TRIM(reg_eff.name) <> ''
        ) scoped_regions
      ) vin_regions ON TRUE
      LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
      ORDER BY p.updated_at DESC
      `,
      [...params, ps, offset],
    );

    return {
      query: queryText,
      scope: s,
      page: p,
      pageSize: ps,
      total,
      results: rowsRes.rows || [],
    };
  }

  /**
   * VIN-grain search: returns one row per matched VIN (instead of one row per field fix).
   * Used by the Universal Search page when the VIN scope chip is active so the
   * results table can render in the same shape as the Reports Gallery
   * "VIN Level Report" tab.
   *
   * Match clause is restricted to `field_fix_vins.vin ILIKE %q%` only — by design
   * (no fallback to wsc / parts / accounting order).
   *
   * Visibility (RC region / GD country) and field-fix-level filters are mirrored
   * from `searchFieldFixes` so the same filter sheet on the page continues to work.
   */
  static async searchVins({
    q,
    page = 1,
    pageSize = 10,
    filters: rawFilters = {},
    rcRegionIds = null,
    rcRegionCenterNames = null,
    gdCountryLabels = null,
  }) {
    const filters = sanitizeSearchFilters(rawFilters);
    const queryText = sanitizeSearchText(q);
    const p = Number.isFinite(Number(page)) ? Math.max(1, Number(page)) : 1;
    const ps = Number.isFinite(Number(pageSize)) ? Math.max(1, Math.min(1000, Number(pageSize))) : 10;
    const offset = (p - 1) * ps;

    const vis = buildVisibilitySql({ user: null, rcRegionIds, gdCountryLabels });
    const visParams = vis.params || [];

    const clauses = [];
    const params = [];
    let pc = 1;

    const add = (sql, value) => {
      clauses.push(sql.replace(/\$X/g, `$${pc}`));
      params.push(value);
      pc += 1;
    };

    const visSql = visParams.length
      ? vis.sql.replace(/\$1(?!\d)/g, `$${pc}`)
      : vis.sql;
    clauses.push(visSql);
    for (const v of visParams) {
      params.push(v);
      pc += 1;
    }

    if (queryText) {
      add(`fv.vin ILIKE $X`, likePattern(queryText));
    }
    const rcCenterNames = (Array.isArray(rcRegionCenterNames) ? rcRegionCenterNames : [])
      .map((n) => String(n || '').trim().toLowerCase())
      .filter(Boolean);
    if (rcCenterNames.length > 0) {
      // Scope by countries mapped to the RC region center (APAC, etc.), not commercial region_id alone.
      add(
        `EXISTS (
          SELECT 1
          FROM gd_regioncenter grc
          INNER JOIN country_rc_mapping crm ON crm.rc_id = grc.regioncenter_id
            AND (crm.is_active IS NULL OR crm.is_active = true)
          INNER JOIN gd_countries gdc ON gdc.country_id = crm.country_id
          INNER JOIN countries c_rc ON LOWER(TRIM(c_rc.name)) = LOWER(TRIM(gdc.country_name))
          WHERE (grc.is_active IS NULL OR grc.is_active = true)
            AND (
              LOWER(TRIM(grc.regioncenter_name)) = ANY($X::text[])
              OR LOWER(TRIM(grc.regioncenter_code)) = ANY($X::text[])
            )
            AND (
              c_rc.id = COALESCE(fv.country_id, vm.country_id, ff.country_id)
              OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) = LOWER(TRIM(gdc.country_name))
              OR LOWER(TRIM(COALESCE(fv.country_code_raw, ''))) = LOWER(TRIM(gdc.country_code))
            )
        )`,
        rcCenterNames,
      );
    } else if (Array.isArray(rcRegionIds) && rcRegionIds.length > 0) {
      // RC should only see VIN rows in its effective region scope.
      add(`COALESCE(fv.vin_region_id, c.region_id) = ANY($X::uuid[])`, rcRegionIds);
    }

    if (filters?.status) {
      const statusList = String(filters.status)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (statusList.length === 1) {
        add(`ff.status = $X`, statusList[0]);
      } else if (statusList.length > 1) {
        add(`ff.status = ANY($X::text[])`, statusList);
      }
    }
    if (filters?.type) {
      const typeList = String(filters.type)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (typeList.length === 1) {
        add(`ff.campaign_type = $X`, typeList[0]);
      } else if (typeList.length > 1) {
        add(`ff.campaign_type = ANY($X::text[])`, typeList);
      }
    }
    applyVinRegionFilter(add, parseUuidIdList(filters, 'region_ids', 'region_id'));
    applyVinCountryFilter(add, parseUuidIdList(filters, 'country_ids', 'country_id'));
    if (filters?.vehicle_model_id) add(`ff.vehicle_model_id = $X::uuid`, String(filters.vehicle_model_id));
    if (filters?.release_date_from) add(`ff.qm_release_date >= $X::date`, String(filters.release_date_from));
    if (filters?.release_date_to) add(`ff.qm_release_date <= $X::date`, String(filters.release_date_to));
    if (filters?.end_date_from) add(`ff.target_end_date >= $X::date`, String(filters.end_date_from));
    if (filters?.end_date_to) add(`ff.target_end_date <= $X::date`, String(filters.end_date_to));
    applyReportsGalleryFilters(add, filters, { vinLevel: true, clauses });

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';

    const vinFromJoin = `
      FROM field_fixes ff
      JOIN field_fix_vins fv ON fv.field_fix_id = ff.id
      LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id, ff.country_id)
      LEFT JOIN regions r ON r.id = COALESCE(fv.vin_region_id, c.region_id)
    `;

    const totalRes = await query(
      `
      SELECT COUNT(*)::int AS c
      ${vinFromJoin}
      ${where}
      `,
      params,
    );
    const total = totalRes.rows?.[0]?.c ?? 0;

    const rowsRes = await query(
      `
      WITH page_rows AS MATERIALIZED (
        SELECT fv.id AS fv_id, ff.updated_at, fv.vin
        ${vinFromJoin}
        ${where}
        ORDER BY ff.updated_at DESC, fv.vin ASC
        LIMIT $${pc} OFFSET $${pc + 1}
      )
      SELECT
        fv.id                                                 AS id,
        fv.vin                                                AS vin,
        ff.id                                                 AS field_fix_id,
        ff.name                                               AS field_fix_name,
        ff.campaign_type                                      AS campaign_type,
        ff.target_end_date                                    AS target_end_date,
        ff.cft_number                                         AS cft_number,
        ff.region_id                                          AS region_id,
        ff.country_id                                         AS country_id,
        ff.vehicle_model_id                                   AS vehicle_model_id,
        COALESCE(fv.resolved_wsc_code, ff.wsc_code)             AS wsc_code,
        r.name                                                AS region_name,
        COALESCE(c.name, fv.country_name_raw)                 AS country_name,
        fv.status                                             AS status,
        fv.completion_date                                    AS completion_date
      FROM page_rows pr
      JOIN field_fix_vins fv ON fv.id = pr.fv_id
      JOIN field_fixes ff ON ff.id = fv.field_fix_id
      LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id, ff.country_id)
      LEFT JOIN regions r ON r.id = COALESCE(fv.vin_region_id, c.region_id)
      ORDER BY pr.updated_at DESC, pr.vin ASC
      `,
      [...params, ps, offset],
    );

    return {
      query: queryText,
      page: p,
      pageSize: ps,
      total,
      results: rowsRes.rows || [],
    };
  }
}

