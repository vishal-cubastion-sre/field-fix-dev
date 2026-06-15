import pool, { query } from '../config/database.js';

export class FieldFixModel {
  /** Parse upload/API values into a Date for Postgres DATE columns, or null. */
  static _coerceSqlDate(value) {
    if (value == null || value === '') return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const s = String(value).trim();
    if (!s || s.toLowerCase() === 'unknown') return null;
    const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) {
      const d = new Date(`${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`);
      return Number.isNaN(d.getTime()) ? null : d;
    }
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  /**
   * Replace the full VIN set for this field fix (bulk create / re-submit with same WSC).
   * Previously we only INSERT … ON CONFLICT DO NOTHING and set total_vins = unique.length,
   * which left orphan rows when the user removed VINs — total_vins could be 2 while field_fix_vins still had 4 rows.
   */
  static async upsertFieldFixVinRows(fieldFixId, vinStrings = [], client) {
    const unique = Array.from(
      new Set(
        (Array.isArray(vinStrings) ? vinStrings : [])
          .map((v) => String(v || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );

    await client.query(`DELETE FROM field_fix_vins WHERE field_fix_id = $1`, [fieldFixId]);

    if (unique.length === 0) {
      await client.query(`UPDATE field_fixes SET total_vins = 0 WHERE id = $1`, [fieldFixId]);
      return 0;
    }

    for (const vin of unique) {
      await client.query(
        `
        INSERT INTO field_fix_vins (field_fix_id, vin, status)
        VALUES ($1, $2, 'pending')
        `,
        [fieldFixId, vin]
      );
    }

    const countRes = await client.query(
      `SELECT COUNT(*)::int AS c FROM field_fix_vins WHERE field_fix_id = $1`,
      [fieldFixId]
    );
    const total = countRes.rows[0].c;
    await client.query(`UPDATE field_fixes SET total_vins = $1 WHERE id = $2`, [total, fieldFixId]);

    return total;
  }

  static async checkNameExists(name) {
    const result = await query('SELECT id FROM field_fixes WHERE LOWER(name) = LOWER($1) LIMIT 1', [name]);
    return result.rows.length > 0;
  }

  /**
   * Shared SQL column expressions for region-release rollups used by list
   * projections. Each list query references `ff.id` from the outer FROM, so
   * we inline these as correlated subqueries. Aliased inner tables avoid
   * collisions with outer aliases (`vm`, `c`).
   */
  static _releaseRollupColumnsSql() {
    return `
        EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.released_to_rc_at IS NOT NULL
        ) AS any_region_released_to_ro,
        (
          ff.gd_release_countries IS NOT NULL
          AND cardinality(ff.gd_release_countries) > 0
        ) AS any_gd_country_released,
        (
          SELECT COUNT(DISTINCT frr_cnt.region_id)::int
          FROM field_fix_region_releases frr_cnt
          WHERE frr_cnt.field_fix_id = ff.id
            AND frr_cnt.released_to_rc_at IS NOT NULL
        ) AS released_region_count,
        (
          SELECT COUNT(*)::int FROM (
            SELECT DISTINCT s.region_id FROM (
              SELECT vin_region_id AS region_id
              FROM field_fix_vins
              WHERE field_fix_id = ff.id AND vin_region_id IS NOT NULL
              UNION
              SELECT c_aff.region_id AS region_id
              FROM field_fix_vins fv_aff
              LEFT JOIN vins vm_aff ON UPPER(TRIM(vm_aff.vin)) = UPPER(TRIM(fv_aff.vin))
              LEFT JOIN countries c_aff ON c_aff.id = COALESCE(fv_aff.country_id, vm_aff.country_id)
              WHERE fv_aff.field_fix_id = ff.id AND c_aff.region_id IS NOT NULL
            ) s WHERE s.region_id IS NOT NULL
          ) aff
        ) AS affected_region_count,
        (
          EXISTS (
            SELECT 1 FROM (
              SELECT vin_region_id AS region_id
              FROM field_fix_vins
              WHERE field_fix_id = ff.id AND vin_region_id IS NOT NULL
              UNION
              SELECT c_aff.region_id AS region_id
              FROM field_fix_vins fv_aff
              LEFT JOIN vins vm_aff ON UPPER(TRIM(vm_aff.vin)) = UPPER(TRIM(fv_aff.vin))
              LEFT JOIN countries c_aff ON c_aff.id = COALESCE(fv_aff.country_id, vm_aff.country_id)
              WHERE fv_aff.field_fix_id = ff.id AND c_aff.region_id IS NOT NULL
            ) s1 WHERE s1.region_id IS NOT NULL
          )
          AND NOT EXISTS (
            SELECT 1 FROM (
              SELECT vin_region_id AS region_id
              FROM field_fix_vins
              WHERE field_fix_id = ff.id AND vin_region_id IS NOT NULL
              UNION
              SELECT c_aff.region_id AS region_id
              FROM field_fix_vins fv_aff
              LEFT JOIN vins vm_aff ON UPPER(TRIM(vm_aff.vin)) = UPPER(TRIM(fv_aff.vin))
              LEFT JOIN countries c_aff ON c_aff.id = COALESCE(fv_aff.country_id, vm_aff.country_id)
              WHERE fv_aff.field_fix_id = ff.id AND c_aff.region_id IS NOT NULL
            ) s2 WHERE s2.region_id IS NOT NULL
              AND NOT EXISTS (
                SELECT 1 FROM field_fix_region_releases frr2
                WHERE frr2.field_fix_id = ff.id
                  AND frr2.region_id = s2.region_id
                  AND frr2.released_to_rc_at IS NOT NULL
              )
          )
        ) AS all_regions_released_to_ro
    `;
  }

  static async findAll() {
    const result = await query(`
      SELECT
        ff.*,
        COALESCE(vin_regions.region_name, r.name) as region_name,
        r.code as region_code,
        COALESCE(c.name, vin_countries.country_name) as country_name,
        vm.name as vehicle_model_name,
        vm.model_code,
        vm.category as vehicle_model_category,
        a.name as aggregate_name,
        sa.name as sub_aggregate_name,
        ${this._releaseRollupColumnsSql()}
      FROM field_fixes ff
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      LEFT JOIN LATERAL (
        SELECT STRING_AGG(country_name, ', ' ORDER BY country_name) AS country_name
        FROM (
          SELECT DISTINCT TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) IS NOT NULL
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) <> ''
        ) scoped_countries
      ) vin_countries ON TRUE
      ${this._vinRegionsLateralSql()}
      LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
      LEFT JOIN aggregates a ON ff.aggregate_id = a.id
      LEFT JOIN sub_aggregates sa ON ff.sub_aggregate_id = sa.id
      ORDER BY ff.created_at DESC
    `);
    return result.rows;
  }

  static _vinRegionsLateralSql() {
    return `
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
      ) vin_regions ON TRUE`;
  }

  /**
   * RO/GD portal list: aggregate VIN counts and location/WSC labels for the active scope only.
   * @param {'ro' | 'gd'} scopedMode
   */
  static _scopedVinLateralSql(scopedMode) {
    const scopePredicate =
      scopedMode === 'ro'
        ? `COALESCE(fv.vin_region_id, c_vin.region_id) = ANY($RC_REGION_IDS::uuid[])`
        : `(
            LOWER(TRIM(COALESCE(c_vin.name, ''))) = ANY($GD_LABELS::text[])
            OR LOWER(TRIM(COALESCE(c_vin.code, ''))) = ANY($GD_LABELS::text[])
            OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) = ANY($GD_LABELS::text[])
            OR LOWER(TRIM(COALESCE(fv.country_code_raw, ''))) = ANY($GD_LABELS::text[])
          )
          AND (
            ff.gd_release_countries IS NULL
            OR cardinality(ff.gd_release_countries) = 0
            OR LOWER(TRIM(COALESCE(c_vin.name, ''))) IN (
              SELECT LOWER(TRIM(g)) FROM unnest(ff.gd_release_countries) AS g
            )
            OR LOWER(TRIM(COALESCE(c_vin.code, ''))) IN (
              SELECT LOWER(TRIM(g)) FROM unnest(ff.gd_release_countries) AS g
            )
            OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) IN (
              SELECT LOWER(TRIM(g)) FROM unnest(ff.gd_release_countries) AS g
            )
            OR LOWER(TRIM(COALESCE(fv.country_code_raw, ''))) IN (
              SELECT LOWER(TRIM(g)) FROM unnest(ff.gd_release_countries) AS g
            )
          )`;

    return `
      LEFT JOIN LATERAL (
        WITH scoped AS (
          SELECT
            fv.status,
            fv.resolved_wsc_code,
            TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name,
            TRIM(reg_eff.name) AS region_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c_vin.region_id)
          WHERE fv.field_fix_id = ff.id
            AND ${scopePredicate}
        )
        SELECT
          (SELECT COUNT(*)::int FROM scoped) AS scoped_total_vins,
          (SELECT COUNT(*)::int FROM scoped WHERE status = 'completed') AS scoped_completed_vins,
          (
            SELECT STRING_AGG(country_name, ', ' ORDER BY country_name)
            FROM (
              SELECT DISTINCT scoped.country_name AS country_name
              FROM scoped
              WHERE scoped.country_name IS NOT NULL AND scoped.country_name <> ''
            ) scoped_countries
          ) AS scoped_country_name,
          (
            SELECT STRING_AGG(region_name, ', ' ORDER BY region_name)
            FROM (
              SELECT DISTINCT scoped.region_name AS region_name
              FROM scoped
              WHERE scoped.region_name IS NOT NULL AND scoped.region_name <> ''
            ) scoped_regions
          ) AS scoped_region_name,
          NULLIF(
            TRIM(
              (
                SELECT STRING_AGG(
                  DISTINCT NULLIF(TRIM(scoped.resolved_wsc_code), ''),
                  ', ' ORDER BY NULLIF(TRIM(scoped.resolved_wsc_code), '')
                )
                FROM scoped
              )
            ),
            ''
          ) AS scoped_wsc_codes
      ) scoped_vins ON TRUE`;
  }

  /** @returns {'ro' | 'gd' | null} */
  static _resolveScopedMode({ rcRegionIds = null, gdScopeLabels = null } = {}) {
    if (rcRegionIds?.length) return 'ro';
    if (gdScopeLabels?.length) return 'gd';
    return null;
  }

  /** Minimal FROM for COUNT / tab aggregates — filters only reference `ff` or EXISTS subqueries. */
  static _listBaseFromSql() {
    return `FROM field_fixes ff`;
  }

  /**
   * @param {{ scopedMode?: 'ro'|'gd'|null, pageDriven?: boolean }} [opts]
   *   When `pageDriven` is true the query is driven FROM the `page_ids` CTE and
   *   `field_fixes` is INNER JOINed to it. This is critical for pagination: the
   *   per-row VIN LATERALs must only run for the page's rows, not every
   *   `field_fixes` row. (Filtering after the LATERALs computed them for the
   *   whole table was the cause of ~18s list queries.)
   */
  static _listFromJoinSql({ scopedMode = null, pageDriven = false } = {}) {
    const scopedJoin = scopedMode ? this._scopedVinLateralSql(scopedMode) : '';
    const baseFrom = pageDriven
      ? `FROM page_ids p
      JOIN field_fixes ff ON ff.id = p.id`
      : `FROM field_fixes ff`;
    return `
      ${baseFrom}
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      LEFT JOIN LATERAL (
        SELECT STRING_AGG(country_name, ', ' ORDER BY country_name) AS country_name
        FROM (
          SELECT DISTINCT TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) IS NOT NULL
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) <> ''
        ) scoped_countries
      ) vin_countries ON TRUE
      ${this._vinRegionsLateralSql()}
      ${scopedJoin}
      LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
      LEFT JOIN aggregates a ON ff.aggregate_id = a.id
      LEFT JOIN sub_aggregates sa ON ff.sub_aggregate_id = sa.id
    `;
  }

  static _listSelectColumnsSql({ rcRegionIds = null, scopedMode = null } = {}) {
    const rcScopeCol =
      rcRegionIds && rcRegionIds.length > 0
        ? `,
        EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.region_id = ANY($RC_REGION_IDS::uuid[])
            AND frr.released_to_rc_at IS NOT NULL
        ) AS rc_region_released_to_scope,
        EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.region_id = ANY($RC_REGION_IDS::uuid[])
            AND frr.released_to_gd_at IS NOT NULL
        ) AS rc_region_released_to_gd`
        : '';
    const scopedCols = scopedMode
      ? `,
        scoped_vins.scoped_total_vins,
        scoped_vins.scoped_completed_vins,
        scoped_vins.scoped_country_name,
        scoped_vins.scoped_region_name,
        COALESCE(scoped_vins.scoped_wsc_codes, ff.wsc_code) AS scoped_wsc_codes`
      : '';
    return `
        ff.*,
        COALESCE(vin_regions.region_name, r.name) as region_name,
        r.code as region_code,
        COALESCE(c.name, vin_countries.country_name) as country_name,
        vm.name as vehicle_model_name,
        vm.model_code,
        vm.category as vehicle_model_category,
        a.name as aggregate_name,
        sa.name as sub_aggregate_name,
        ${this._releaseRollupColumnsSql()}${rcScopeCol}${scopedCols}
    `;
  }

  /**
   * Bind `$RC_REGION_IDS` in list SELECT columns, reusing an existing param when provided.
   */
  static _bindRcRegionIdsInSelect(selectCols, queryParams, { rcRegionIds, rcRegionIdsParamIndex = null }) {
    if (!rcRegionIds?.length || !selectCols.includes('$RC_REGION_IDS')) {
      return selectCols;
    }
    const idx =
      rcRegionIdsParamIndex != null && rcRegionIdsParamIndex >= 1
        ? rcRegionIdsParamIndex
        : queryParams.length + 1;
    if (idx > queryParams.length) {
      queryParams.push(rcRegionIds);
    }
    return selectCols.replace(/\$RC_REGION_IDS/g, `$${idx}`);
  }

  /**
   * Bind `$GD_LABELS` in list SELECT columns, reusing an existing param when provided.
   */
  static _bindGdScopeLabelsInSelect(selectCols, queryParams, { gdScopeLabels, gdScopeLabelsParamIndex = null }) {
    if (!gdScopeLabels?.length || !selectCols.includes('$GD_LABELS')) {
      return selectCols;
    }
    const idx =
      gdScopeLabelsParamIndex != null && gdScopeLabelsParamIndex >= 1
        ? gdScopeLabelsParamIndex
        : queryParams.length + 1;
    if (idx > queryParams.length) {
      queryParams.push(gdScopeLabels);
    }
    return selectCols.replace(/\$GD_LABELS/g, `$${idx}`);
  }

  static _bindListScopeInSelect(
    selectCols,
    queryParams,
    { rcRegionIds, rcRegionIdsParamIndex, gdScopeLabels, gdScopeLabelsParamIndex } = {},
  ) {
    let sql = selectCols;
    sql = this._bindRcRegionIdsInSelect(sql, queryParams, { rcRegionIds, rcRegionIdsParamIndex });
    sql = this._bindGdScopeLabelsInSelect(sql, queryParams, { gdScopeLabels, gdScopeLabelsParamIndex });
    return sql;
  }

  /**
   * Paginated list with shared joins/rollups as findAll().
   * @param {{ whereSql: string, params: unknown[], limit: number, offset: number, rcRegionIds?: string[] | null, rcRegionIdsParamIndex?: number | null, gdScopeLabels?: string[] | null, gdScopeLabelsParamIndex?: number | null }} opts
   */
  static async findPaged({
    whereSql,
    params,
    limit,
    offset,
    rcRegionIds = null,
    rcRegionIdsParamIndex = null,
    gdScopeLabels = null,
    gdScopeLabelsParamIndex = null,
  }) {
    const scopedMode = this._resolveScopedMode({ rcRegionIds, gdScopeLabels });
    // Drive the data query FROM page_ids so the heavy VIN LATERALs only run for
    // the page's rows (see _listFromJoinSql for why this matters).
    let fromSql = this._listFromJoinSql({ scopedMode, pageDriven: true });
    let selectCols = this._listSelectColumnsSql({ rcRegionIds, scopedMode });
    const queryParams = [...params];
    const scopeBindOpts = {
      rcRegionIds,
      rcRegionIdsParamIndex,
      gdScopeLabels,
      gdScopeLabelsParamIndex,
    };
    // Scope placeholders appear in SELECT columns and in the RO/GD scoped VIN LATERAL (fromSql).
    selectCols = this._bindListScopeInSelect(selectCols, queryParams, scopeBindOpts);
    fromSql = this._bindListScopeInSelect(fromSql, queryParams, scopeBindOpts);

    const baseFromSql = this._listBaseFromSql();
    const countRes = await query(
      `SELECT COUNT(*)::int AS total ${baseFromSql} WHERE ${whereSql}`,
      queryParams
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limitIdx = queryParams.length + 1;
    const offsetIdx = queryParams.length + 2;
    queryParams.push(limit, offset);

    const dataRes = await query(
      `
      WITH page_ids AS MATERIALIZED (
        SELECT ff.id, ff.created_at
        ${baseFromSql}
        WHERE ${whereSql}
        ORDER BY ff.created_at DESC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}
      )
      SELECT ${selectCols}
      ${fromSql}
      ORDER BY p.created_at DESC
      `,
      queryParams
    );

    return { rows: dataRes.rows, total };
  }

  /**
   * Lightweight rows for dashboard widgets (campaign charts, filter dropdowns).
   * Skips VIN LATERAL joins and release rollups.
   */
  static async findWidgetSummary({ whereSql, params }) {
    const res = await query(
      `
      SELECT
        ff.id,
        ff.name,
        ff.campaign_type,
        ff.status,
        ff.total_vins,
        ff.completed_vins,
        ff.cft_number,
        ff.ff_qm_code_number,
        ff.qm_release_date,
        ff.region_id,
        ff.country_id,
        ff.vehicle_model_id,
        ff.wsc_code,
        ff.created_at
      ${this._listBaseFromSql()}
      WHERE ${whereSql}
      ORDER BY ff.created_at DESC
      `,
      [...params],
    );
    return res.rows;
  }

  /** Columns required by DashboardBudgetService (no list rollups / LATERAL joins). */
  static _budgetOverviewSelectSql() {
    return `
      ff.id,
      ff.name,
      ff.ff_qm_code_number,
      ff.cft_number,
      ff.qm_release_date,
      ff.planned_oem_parts_cost,
      ff.planned_labour_cost,
      ff.planned_non_oem_cost,
      ff.planned_services_cost
    `;
  }

  /**
   * Lightweight paginated field fixes for budget overview (COUNT + page in SQL).
   * @param {{ whereSql: string, params: unknown[], limit: number, offset: number }} opts
   */
  static async findBudgetOverviewPaged({ whereSql, params, limit, offset }) {
    const fromSql = `FROM field_fixes ff`;
    const queryParams = [...params];

    const countRes = await query(
      `SELECT COUNT(*)::int AS total ${fromSql} WHERE ${whereSql}`,
      queryParams
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limitIdx = queryParams.length + 1;
    const offsetIdx = queryParams.length + 2;
    queryParams.push(limit, offset);

    const dataRes = await query(
      `
      SELECT ${this._budgetOverviewSelectSql()}
      ${fromSql}
      WHERE ${whereSql}
      ORDER BY ff.created_at DESC
      LIMIT $${limitIdx} OFFSET $${offsetIdx}
      `,
      queryParams
    );

    return { rows: dataRes.rows, total };
  }

  /**
   * All field fixes matching budget/parts overview scope (no pagination).
   * @param {{ whereSql: string, params: unknown[] }} opts
   */
  static async findBudgetOverviewAll({ whereSql, params }) {
    const fromSql = `FROM field_fixes ff`;
    const dataRes = await query(
      `
      SELECT ${this._budgetOverviewSelectSql()}
      ${fromSql}
      WHERE ${whereSql}
      ORDER BY ff.created_at DESC
      `,
      [...params],
    );
    return dataRes.rows;
  }

  /**
   * Progress bucket counts for dashboard widgets (same visibility/filters as findPaged).
   */
  static async countProgressBuckets({
    whereSql,
    params,
    rcRegionIds = null,
    rcRegionIdsParamIndex = null,
  }) {
    void rcRegionIds;
    void rcRegionIdsParamIndex;
    const fromSql = this._listBaseFromSql();
    const pctExpr = `CASE WHEN COALESCE(ff.total_vins, 0) = 0 THEN 0 ELSE ROUND(100.0 * COALESCE(ff.completed_vins, 0) / NULLIF(ff.total_vins, 0)) END`;
    const queryParams = [...params];

    const res = await query(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE ${pctExpr} >= 70)::int AS on_track,
        COUNT(*) FILTER (WHERE ${pctExpr} >= 30 AND ${pctExpr} < 70)::int AS attention,
        COUNT(*) FILTER (WHERE ${pctExpr} < 30)::int AS urgent
      ${fromSql}
      WHERE ${whereSql}
      `,
      queryParams,
    );
    const row = res.rows[0] ?? {};
    return {
      total: row.total ?? 0,
      on_track: row.on_track ?? 0,
      attention: row.attention ?? 0,
      urgent: row.urgent ?? 0,
    };
  }

  /**
   * All rows matching filters (for CSV export).
   */
  static async findAllMatching({
    whereSql,
    params,
    rcRegionIds = null,
    rcRegionIdsParamIndex = null,
    gdScopeLabels = null,
    gdScopeLabelsParamIndex = null,
  }) {
    const scopedMode = this._resolveScopedMode({ rcRegionIds, gdScopeLabels });
    let fromSql = this._listFromJoinSql({ scopedMode });
    let selectCols = this._listSelectColumnsSql({ rcRegionIds, scopedMode });
    const queryParams = [...params];
    const scopeBindOpts = {
      rcRegionIds,
      rcRegionIdsParamIndex,
      gdScopeLabels,
      gdScopeLabelsParamIndex,
    };
    selectCols = this._bindListScopeInSelect(selectCols, queryParams, scopeBindOpts);
    fromSql = this._bindListScopeInSelect(fromSql, queryParams, scopeBindOpts);

    const dataRes = await query(
      `
      SELECT DISTINCT ON (ff.id) ${selectCols}
      ${fromSql}
      WHERE ${whereSql}
      ORDER BY ff.id, ff.created_at DESC
      `,
      queryParams
    );
    return dataRes.rows;
  }

  static async countTabAggregates({
    whereSql,
    params,
    countsSelectSql,
    rcRegionIds = null,
    rcRegionIdsParamIndex = null,
  }) {
    const fromSql = this._listBaseFromSql();
    let countsSql = countsSelectSql;
    const queryParams = [...params];
    countsSql = this._bindRcRegionIdsInSelect(countsSql, queryParams, {
      rcRegionIds,
      rcRegionIdsParamIndex,
    });

    const res = await query(
      `SELECT ${countsSql} ${fromSql} WHERE ${whereSql}`,
      queryParams
    );
    return res.rows[0] || {};
  }

  static async findById(id) {
    const result = await query(`
      SELECT
        ff.*,
        COALESCE(vin_regions.region_name, r.name) as region_name,
        r.code as region_code,
        COALESCE(c.name, vin_countries.country_name) as country_name,
        vm.name as vehicle_model_name,
        vm.model_code,
        vm.category as vehicle_model_category,
        a.name as aggregate_name,
        sa.name as sub_aggregate_name
      FROM field_fixes ff
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      LEFT JOIN LATERAL (
        SELECT STRING_AGG(country_name, ', ' ORDER BY country_name) AS country_name
        FROM (
          SELECT DISTINCT TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) IS NOT NULL
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) <> ''
        ) scoped_countries
      ) vin_countries ON TRUE
      ${this._vinRegionsLateralSql()}
      LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
      LEFT JOIN aggregates a ON ff.aggregate_id = a.id
      LEFT JOIN sub_aggregates sa ON ff.sub_aggregate_id = sa.id
      WHERE ff.id = $1
    `, [id]);
    return result.rows[0] || null;
  }

  static async findByIdForDocument(id) {
    const result = await query(`
      SELECT ff.*, COALESCE(vin_regions.region_name, r.name) as region_name, r.code as region_code, COALESCE(c.name, vin_countries.country_name) as country_name
      FROM field_fixes ff
      LEFT JOIN regions r ON ff.region_id = r.id
      LEFT JOIN countries c ON ff.country_id = c.id
      LEFT JOIN LATERAL (
        SELECT STRING_AGG(country_name, ', ' ORDER BY country_name) AS country_name
        FROM (
          SELECT DISTINCT TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name
          FROM field_fix_vins fv
          LEFT JOIN vins vm_vin ON UPPER(TRIM(vm_vin.vin)) = UPPER(TRIM(fv.vin))
          LEFT JOIN countries c_vin ON c_vin.id = COALESCE(fv.country_id, vm_vin.country_id)
          WHERE fv.field_fix_id = ff.id
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) IS NOT NULL
            AND TRIM(COALESCE(c_vin.name, NULLIF(TRIM(fv.country_name_raw), ''))) <> ''
        ) scoped_countries
      ) vin_countries ON TRUE
      ${this._vinRegionsLateralSql()}
      WHERE ff.id = $1
    `, [id]);
    return result.rows[0] || null;
  }

  static async findByWscCode(wscCode) {
    const result = await query('SELECT * FROM field_fixes WHERE wsc_code = $1', [wscCode]);
    return result.rows[0] || null;
  }

  static _clampDecimal(val, max = 99999999.99) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.min(Math.max(n, -max), max);
  }

  static _parseVinValidationState(val) {
    if (val == null) return null;
    if (typeof val === 'object') return val;
    if (typeof val === 'string') {
      try {
        const p = JSON.parse(val);
        return typeof p === 'object' && p !== null ? p : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  static async create(data, client = null) {
    const queryFn = client ? client.query.bind(client) : query;

    const treatment =
      data.treatment_of_parts != null && String(data.treatment_of_parts).trim() !== ''
        ? String(data.treatment_of_parts).trim()
        : null;
    const vinValState = FieldFixModel._parseVinValidationState(data.vin_validation_state);

    const result = await queryFn(`
      INSERT INTO field_fixes (
        name, wsc_code, kit_part_number, mftbc_accounting_order,
        campaign_type, severity, status, region_id, country_id,
        vehicle_model_id, aggregate_id, sub_aggregate_id,
        pqr_trp_number, ff_qm_code_number, qm_release_date, target_end_date,
        target_date_overridden, budget_allocated, cft_number, cft_type,
        work_description, work_summary, labor_hours, total_vins,
        parts_not_applicable, remarks,
        planned_oem_parts_cost, planned_labour_cost, planned_services_cost, planned_non_oem_cost,
        planned_jimuhi_cost,
        vehicle_scope_category, treatment_of_parts, vin_validation_state, manufacturer_key
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35)
      RETURNING *
    `, [
      data.name || null,
      data.wsc_code || null,
      data.kit_part_number || null,
      data.mftbc_accounting_order || null,
      data.campaign_type || null,
      data.severity || null,
      data.status || 'draft',
      data.region_id || null,
      data.country_id || null,
      data.vehicle_model_id || null,
      data.aggregate_id || null,
      data.sub_aggregate_id || null,
      data.pqr_trp_number || null,
      data.ff_qm_code_number || null,
      data.qm_release_date || null,
      data.target_end_date || null,
      data.target_date_overridden ?? false,
      FieldFixModel._clampDecimal(data.budget_allocated),
      data.cft_number || null,
      data.cft_type || null,
      data.work_description || null,
      data.work_summary || null,
      FieldFixModel._clampDecimal(data.labor_hours),
      data.total_vins || 0,
      data.parts_not_applicable ?? false,
      data.remarks || null,
      FieldFixModel._clampDecimal(data.planned_oem_parts_cost),
      FieldFixModel._clampDecimal(data.planned_labour_cost),
      FieldFixModel._clampDecimal(data.planned_services_cost),
      FieldFixModel._clampDecimal(data.planned_non_oem_cost),
      data.planned_jimuhi_cost != null ? FieldFixModel._clampDecimal(data.planned_jimuhi_cost) : null,
      data.vehicle_scope_category || null,
      treatment,
      vinValState,
      data.manufacturer_key || null,
    ]);
    return result.rows[0];
  }

  static async update(id, data, client = null) {
    const queryFn = client ? client.query.bind(client) : query;

    const result = await queryFn(`
      UPDATE field_fixes SET
        name = COALESCE($1, name),
        wsc_code = COALESCE($2, wsc_code),
        kit_part_number = COALESCE($3, kit_part_number),
        mftbc_accounting_order = COALESCE($4, mftbc_accounting_order),
        campaign_type = COALESCE($5, campaign_type),
        severity = COALESCE($6, severity),
        status = COALESCE($7, status),
        region_id = COALESCE($8, region_id),
        country_id = COALESCE($9, country_id),
        vehicle_model_id = COALESCE($10, vehicle_model_id),
        aggregate_id = COALESCE($11, aggregate_id),
        sub_aggregate_id = COALESCE($12, sub_aggregate_id),
        pqr_trp_number = COALESCE($13, pqr_trp_number),
        ff_qm_code_number = COALESCE($14, ff_qm_code_number),
        qm_release_date = COALESCE($15, qm_release_date),
        target_end_date = COALESCE($16, target_end_date),
        target_date_overridden = COALESCE($17, target_date_overridden),
        budget_allocated = COALESCE($18, budget_allocated),
        cft_number = COALESCE($19, cft_number),
        cft_type = COALESCE($20, cft_type),
        work_description = COALESCE($21, work_description),
        work_summary = COALESCE($22, work_summary),
        reason_for_return = COALESCE($23, reason_for_return),
        reason_for_re_release = COALESCE($24, reason_for_re_release),
        revised_by = COALESCE($25, revised_by),
        revised_date = COALESCE($26, revised_date),
        revision_remarks = COALESCE($27, revision_remarks),
        labor_hours = COALESCE($28, labor_hours),
        total_vins = COALESCE($29, total_vins),
        completed_vins = COALESCE($30, completed_vins),
        parts_not_applicable = COALESCE($31, parts_not_applicable),
        remarks = COALESCE($32, remarks),
        planned_oem_parts_cost = COALESCE($33, planned_oem_parts_cost),
        planned_labour_cost = COALESCE($34, planned_labour_cost),
        planned_services_cost = COALESCE($35, planned_services_cost),
        planned_non_oem_cost = COALESCE($36, planned_non_oem_cost),
        planned_jimuhi_cost = COALESCE($37, planned_jimuhi_cost),
        cs_approver_signed_off = COALESCE($38, cs_approver_signed_off),
        cs_overrides = COALESCE($39, cs_overrides),
        vehicle_scope_category = COALESCE($40, vehicle_scope_category),
        treatment_of_parts = COALESCE($41, treatment_of_parts),
        vin_validation_state = COALESCE($42::jsonb, vin_validation_state),
        gd_release_countries = COALESCE($43::text[], gd_release_countries),
        gd_release_external_emails = COALESCE($44::text[], gd_release_external_emails),
        manufacturer_key = COALESCE($45, manufacturer_key),
        updated_at = NOW()
      WHERE id = $46
      RETURNING *
    `, [
      data.name || null,
      data.wsc_code || null,
      data.kit_part_number || null,
      data.mftbc_accounting_order || null,
      data.campaign_type || null,
      data.severity || null,
      data.status || null,
      data.region_id || null,
      data.country_id || null,
      data.vehicle_model_id || null,
      data.aggregate_id || null,
      data.sub_aggregate_id || null,
      data.pqr_trp_number || null,
      data.ff_qm_code_number || null,
      data.qm_release_date || null,
      data.target_end_date || null,
      data.target_date_overridden ?? null,
      data.budget_allocated != null ? FieldFixModel._clampDecimal(data.budget_allocated) : null,
      data.cft_number || null,
      data.cft_type || null,
      data.work_description || null,
      data.work_summary || null,
      data.reason_for_return || null,
      data.reason_for_re_release || null,
      data.revised_by || null,
      data.revised_date || null,
      data.revision_remarks || null,
      data.labor_hours != null ? FieldFixModel._clampDecimal(data.labor_hours) : null,
      data.total_vins ?? null,
      data.completed_vins ?? null,
      data.parts_not_applicable ?? null,
      data.remarks || null,
      data.planned_oem_parts_cost != null ? FieldFixModel._clampDecimal(data.planned_oem_parts_cost) : null,
      data.planned_labour_cost != null ? FieldFixModel._clampDecimal(data.planned_labour_cost) : null,
      data.planned_services_cost != null ? FieldFixModel._clampDecimal(data.planned_services_cost) : null,
      data.planned_non_oem_cost != null ? FieldFixModel._clampDecimal(data.planned_non_oem_cost) : null,
      data.planned_jimuhi_cost != null ? FieldFixModel._clampDecimal(data.planned_jimuhi_cost) : null,
      data.cs_approver_signed_off !== undefined ? !!data.cs_approver_signed_off : null,
      data.cs_overrides !== undefined ? (data.cs_overrides ? JSON.stringify(data.cs_overrides) : null) : null,
      data.vehicle_scope_category !== undefined
        ? (data.vehicle_scope_category != null && String(data.vehicle_scope_category).trim() !== ''
            ? String(data.vehicle_scope_category).trim()
            : null)
        : null,
      data.treatment_of_parts !== undefined
        ? (data.treatment_of_parts != null && String(data.treatment_of_parts).trim() !== ''
            ? String(data.treatment_of_parts).trim()
            : null)
        : null,
      data.vin_validation_state !== undefined
        ? FieldFixModel._parseVinValidationState(data.vin_validation_state)
        : null,
      data.gd_release_countries !== undefined
        ? (Array.isArray(data.gd_release_countries) ? data.gd_release_countries : [])
        : null,
      data.gd_release_external_emails !== undefined
        ? (Array.isArray(data.gd_release_external_emails) ? data.gd_release_external_emails : [])
        : null,
      data.manufacturer_key !== undefined
        ? (data.manufacturer_key != null && String(data.manufacturer_key).trim() !== ''
            ? String(data.manufacturer_key).trim().slice(0, 50)
            : null)
        : null,
      id
    ]);
    return result.rows[0] || null;
  }

  /** Sets `vin_validation_state` explicitly (including null). Used by PATCH; avoids COALESCE skip semantics on main update. */
  static async setVinValidationState(id, state, client = null) {
    const queryFn = client ? client.query.bind(client) : query;
    const parsed =
      state === null || state === undefined
        ? null
        : FieldFixModel._parseVinValidationState(state);
    const result = await queryFn(
      `UPDATE field_fixes SET vin_validation_state = $2, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id, parsed]
    );
    return result.rows[0] || null;
  }

  static async delete(id) {
    const result = await query('DELETE FROM field_fixes WHERE id = $1 RETURNING *', [id]);
    return result.rows[0] || null;
  }

  static async saveProcedures(fieldFixId, procedures, client = null) {
    const queryFn = client ? client.query.bind(client) : query;
    // Clear existing procedures
    await queryFn('DELETE FROM field_fix_procedures WHERE field_fix_id = $1', [fieldFixId]);

    if (!procedures || procedures.length === 0) return;

    // Insert new procedures
    let order = 1;
    for (const proc of procedures) {
      await queryFn(`
        INSERT INTO field_fix_procedures (
          field_fix_id, step_number, description, labor_time, part_number, primary_wsc_code
        ) VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        fieldFixId,
        order++,
        proc.description || '',
        FieldFixModel._clampDecimal(proc.laborTime || proc.labor_time),
        proc.partNumber || proc.part_number || null,
        proc.primaryWscCode || proc.primary_wsc_code || null
      ]);
    }
  }

  static async getProcedures(fieldFixId) {
    const result = await query('SELECT * FROM field_fix_procedures WHERE field_fix_id = $1 ORDER BY step_number', [fieldFixId]);
    return result.rows;
  }

  static async getVins(fieldFixId) {
    const result = await query(
      `
      SELECT
        fv.*,
        c.name AS country_name,
        c.code AS country_code,
        c.region_id AS country_region_id,
        COALESCE(fv.vin_region_id, c.region_id) AS effective_region_id,
        reg_eff.code AS effective_region_code,
        reg_eff.name AS effective_region_name,
        reg_eff.code AS vin_region_code,
        reg_eff.name AS vin_region_name,
        vm.model_name AS vin_master_model_name,
        vm.production_date AS vin_master_production_date
      FROM field_fix_vins fv
      LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
      LEFT JOIN regions reg_eff ON reg_eff.id = COALESCE(fv.vin_region_id, c.region_id)
      WHERE fv.field_fix_id = $1
      ORDER BY fv.vin
      `,
      [fieldFixId]
    );
    return (result.rows || []).map((row) => {
      const vt =
        row.vehicle_type != null && String(row.vehicle_type).trim() !== ''
          ? String(row.vehicle_type).trim()
          : null;
      const masterModel =
        row.vin_master_model_name != null && String(row.vin_master_model_name).trim() !== ''
          ? String(row.vin_master_model_name).trim()
          : null;
      const model_name = vt || masterModel || null;
      const mergedProd =
        row.production_date != null ? row.production_date : row.vin_master_production_date;
      const { vin_master_model_name, vin_master_production_date, ...rest } = row;
      return { ...rest, model_name, production_date: mergedProd };
    });
  }

  /**
   * Distinct country display names from VIN rows whose effective WSC region is in `wscRegionIds`
   * (same effective region as getVins: COALESCE(vin_region_id, country.region_id)).
   */
  static async getVinCountryNamesForWscRegions(fieldFixId, wscRegionIds) {
    if (!fieldFixId || !wscRegionIds || wscRegionIds.length === 0) return [];
    const result = await query(
      `
      WITH scoped AS (
        SELECT DISTINCT TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name
        FROM field_fix_vins fv
        LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
        LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
        WHERE fv.field_fix_id = $1
          AND COALESCE(fv.vin_region_id, c.region_id) IS NOT NULL
          AND COALESCE(fv.vin_region_id, c.region_id) = ANY($2::uuid[])
          AND TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), ''))) IS NOT NULL
          AND TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), ''))) <> ''

        UNION

        /* VIN row is in scope via vin_region_id but no country on row/master: use all WSC countries in that region. */
        SELECT DISTINCT TRIM(c2.name) AS country_name
        FROM field_fix_vins fv
        LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
        INNER JOIN countries c2 ON c2.region_id = fv.vin_region_id
        WHERE fv.field_fix_id = $1
          AND fv.vin_region_id = ANY($2::uuid[])
          AND COALESCE(fv.country_id, vm.country_id) IS NULL
      )
      SELECT country_name FROM scoped WHERE country_name IS NOT NULL AND country_name <> ''
      ORDER BY 1
      `,
      [fieldFixId, wscRegionIds]
    );
    return (result.rows || []).map((r) => r.country_name).filter(Boolean);
  }

  /** Distinct regions covering this field fix from VIN country master only (countries.region_id). */
  static async getVinAffectedRegionIds(fieldFixId) {
    const result = await query(
      `
      SELECT DISTINCT c.region_id
      FROM field_fix_vins fv
      LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
      WHERE fv.field_fix_id = $1 AND c.region_id IS NOT NULL
      `,
      [fieldFixId]
    );
    return (result.rows || []).map((r) => r.region_id).filter(Boolean);
  }

  /** gd_regioncenter rows for WSC regions that appear on this field fix's VINs. */
  static async getParticipatingRegionCenters(fieldFixId) {
    const regionIds = await FieldFixModel.getVinAffectedRegionIds(fieldFixId);
    if (!regionIds.length) return [];
    // field_fix_vins.vin_region_id / countries.region_id → regions.id (UUID);
    // notification release uses gd_regioncenter (integer regioncenter_id) — join via aligned codes/names.
    const result = await query(
      `SELECT DISTINCT grc.regioncenter_id AS id, grc.regioncenter_code, grc.regioncenter_name
       FROM gd_regioncenter grc
       INNER JOIN regions r ON r.id = ANY($1::uuid[])
         AND (
           LOWER(TRIM(COALESCE(r.code, ''))) = LOWER(TRIM(COALESCE(grc.regioncenter_code, '')))
           OR LOWER(TRIM(COALESCE(r.name, ''))) = LOWER(TRIM(COALESCE(grc.regioncenter_name, '')))
         )
       ORDER BY grc.regioncenter_name`,
      [regionIds]
    );
    return result.rows || [];
  }

  /** Distinct country display names from all VIN rows on this field fix. */
  static async getParticipatingCountryNames(fieldFixId) {
    const result = await query(
      `
      SELECT DISTINCT TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), ''))) AS country_name
      FROM field_fix_vins fv
      LEFT JOIN vins vm ON UPPER(TRIM(vm.vin)) = UPPER(TRIM(fv.vin))
      LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm.country_id)
      WHERE fv.field_fix_id = $1
        AND TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), ''))) IS NOT NULL
        AND TRIM(COALESCE(c.name, NULLIF(TRIM(fv.country_name_raw), ''))) <> ''
      ORDER BY 1
      `,
      [fieldFixId]
    );
    return (result.rows || []).map((r) => r.country_name).filter(Boolean);
  }

  /**
   * Replace all VIN rows for a field fix (used after Falcon sync / bulk create).
   * @param {Array<object>} rows
   */
  static async replaceAllFieldFixVins(fieldFixId, rows, fieldFixData, client) {
    const q = client.query.bind(client);
    await q(`DELETE FROM field_fix_vins WHERE field_fix_id = $1`, [fieldFixId]);

    const laborHours = fieldFixData?.labor_hours != null ? FieldFixModel._clampDecimal(fieldFixData.labor_hours) : null;
    const targetDate = fieldFixData?.target_end_date || null;

    for (const r of rows) {
      const vinStr = String(r.vin || '').trim();
      if (!vinStr) continue;

      const modelName =
        r.model_name != null && String(r.model_name).trim() !== '' ? String(r.model_name).trim() : null;
      const vehicleType =
        r.vehicle_type != null && String(r.vehicle_type).trim() !== ''
          ? String(r.vehicle_type).trim()
          : modelName;
      const prodDate = FieldFixModel._coerceSqlDate(r.production_date);

      await q(
        `INSERT INTO vins (vin, model_name, production_date)
         VALUES ($1, $2, $3)
         ON CONFLICT (vin) DO UPDATE SET
           model_name = COALESCE(EXCLUDED.model_name, vins.model_name),
           production_date = COALESCE(EXCLUDED.production_date, vins.production_date),
           updated_at = NOW()`,
        [vinStr, modelName, prodDate]
      );

      await q(
        `
        INSERT INTO field_fix_vins (
          field_fix_id, vin, status, labor_hours, target_date,
          step_number, country_id, country_code_raw, country_name_raw,
          resolved_wsc_code, resolution_source, vin_region_id,
          vehicle_type, production_date
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        `,
        [
          fieldFixId,
          vinStr,
          r.status || 'pending',
          r.labor_hours != null ? FieldFixModel._clampDecimal(r.labor_hours) : laborHours,
          r.target_date || targetDate,
          r.step_number != null ? Number(r.step_number) : null,
          r.country_id || null,
          r.country_code_raw || null,
          r.country_name_raw || null,
          r.resolved_wsc_code || null,
          r.resolution_source || null,
          r.vin_region_id || null,
          vehicleType,
          prodDate
        ]
      );
    }

    const countRes = await q(`SELECT COUNT(*)::int AS c FROM field_fix_vins WHERE field_fix_id = $1`, [fieldFixId]);
    const total = countRes.rows[0].c;
    await q(`UPDATE field_fixes SET total_vins = $1 WHERE id = $2`, [total, fieldFixId]);
    return total;
  }

  static async processVins(fieldFixId, vinList, fieldFixData, client) {
    if (!vinList || !Array.isArray(vinList) || vinList.length === 0) {
      return 0;
    }

    let count = 0;
    for (const vinItem of vinList) {
      const vinStr = (vinItem.VIN || vinItem.vin || '').trim();
      if (!vinStr) continue;

      // 1. Ensure VIN exists in master table
      await client.query(`
        INSERT INTO vins (vin, model_name)
        VALUES ($1, $2)
        ON CONFLICT (vin) DO UPDATE SET
          model_name = EXCLUDED.model_name,
          updated_at = NOW()
      `, [vinStr, vinItem.Model || vinItem.model || null]);

      // 2. Map to Field Fix
      await client.query(`
        INSERT INTO field_fix_vins (
          field_fix_id, vin, status, labor_hours, target_date
        ) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (field_fix_id, vin) DO NOTHING
      `, [
        fieldFixId,
        vinStr,
        vinItem['VIN Completed Date'] ? 'completed' : 'pending',
        fieldFixData.labor_hours,
        fieldFixData.target_end_date
      ]);
      count++;
    }

    // Update total count
    const countRes = await client.query('SELECT COUNT(*) FROM field_fix_vins WHERE field_fix_id = $1', [fieldFixId]);
    const totalCount = parseInt(countRes.rows[0].count);
    await client.query('UPDATE field_fixes SET total_vins = $1 WHERE id = $2', [totalCount, fieldFixId]);

    return totalCount;
  }

  static async getApprovalHistory(fieldFixId) {
    try {
      const result = await query(
        `SELECT id, field_fix_id, step, role, action, remarks, acted_at, acted_by, created_at
         FROM field_fix_approval_history
         WHERE field_fix_id = $1
         ORDER BY created_at ASC`,
        [fieldFixId]
      );
      return result.rows || [];
    } catch (err) {
      // Table may not exist yet if migration 019 has not run; guarantee array response
      return [];
    }
  }

  static async getRegionReleases(fieldFixId) {
    try {
      const result = await query(
        `SELECT frr.*, r.name as region_name, r.code as region_code
         FROM field_fix_region_releases frr
         JOIN regions r ON r.id = frr.region_id
         WHERE frr.field_fix_id = $1
         ORDER BY r.name`,
        [fieldFixId]
      );
      return result.rows || [];
    } catch (err) {
      return [];
    }
  }

  static coerceRegionReleaseTimestamp(value) {
    if (value === undefined) return undefined;
    if (value === null || value === false) return null;
    if (value === true) return new Date().toISOString();
    return value;
  }

  static async upsertRegionRelease(fieldFixId, regionId, data, client = null) {
    const queryFn = client ? client.query.bind(client) : query;
    const raw = data || {};
    const documents_generated_at = FieldFixModel.coerceRegionReleaseTimestamp(raw.documents_generated_at);
    const released_to_cs_approver_at = FieldFixModel.coerceRegionReleaseTimestamp(raw.released_to_cs_approver_at);
    const released_to_rc_at = FieldFixModel.coerceRegionReleaseTimestamp(raw.released_to_rc_at);
    const cs_approver_approved_at = FieldFixModel.coerceRegionReleaseTimestamp(raw.cs_approver_approved_at);
    const released_to_gd_at = FieldFixModel.coerceRegionReleaseTimestamp(raw.released_to_gd_at);
    const released_to_gd_by =
      raw.released_to_gd_by !== undefined
        ? raw.released_to_gd_by
        : released_to_gd_at !== undefined && released_to_gd_at !== null
          ? null
          : undefined;
    const result = await queryFn(
      `INSERT INTO field_fix_region_releases (
         field_fix_id, region_id, documents_generated_at, released_to_cs_approver_at,
         released_to_rc_at, cs_approver_approved_at, released_to_gd_at, released_to_gd_by, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (field_fix_id, region_id) DO UPDATE SET
         documents_generated_at = COALESCE(EXCLUDED.documents_generated_at, field_fix_region_releases.documents_generated_at),
         released_to_cs_approver_at = COALESCE(EXCLUDED.released_to_cs_approver_at, field_fix_region_releases.released_to_cs_approver_at),
         released_to_rc_at = COALESCE(EXCLUDED.released_to_rc_at, field_fix_region_releases.released_to_rc_at),
         cs_approver_approved_at = COALESCE(EXCLUDED.cs_approver_approved_at, field_fix_region_releases.cs_approver_approved_at),
         released_to_gd_at = COALESCE(EXCLUDED.released_to_gd_at, field_fix_region_releases.released_to_gd_at),
         released_to_gd_by = COALESCE(EXCLUDED.released_to_gd_by, field_fix_region_releases.released_to_gd_by),
         updated_at = NOW()
       RETURNING *`,
      [
        fieldFixId,
        regionId,
        documents_generated_at !== undefined ? documents_generated_at : null,
        released_to_cs_approver_at !== undefined ? released_to_cs_approver_at : null,
        released_to_rc_at !== undefined ? released_to_rc_at : null,
        cs_approver_approved_at !== undefined ? cs_approver_approved_at : null,
        released_to_gd_at !== undefined ? released_to_gd_at : null,
        released_to_gd_by !== undefined ? released_to_gd_by : null,
      ]
    );
    return result.rows[0];
  }

  static async clearRegionReleaseMilestones(fieldFixId) {
    await query(
      `UPDATE field_fix_region_releases
       SET released_to_cs_approver_at = NULL,
           released_to_rc_at = NULL,
           released_to_gd_at = NULL,
           released_to_gd_by = NULL,
           updated_at = NOW()
       WHERE field_fix_id = $1`,
      [fieldFixId]
    );
  }

  /** True if `value` is a WSC regions.id UUID string (not a gd region center name). */
  static isWscRegionUuid(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
  }

  /**
   * Resolve `rc_region_id` query param: either a single WSC region UUID or a gd_regioncenter.regioncenter_name.
   * @returns {Promise<string[]>} WSC region UUID strings (empty if name unknown or no mapping).
   */
  static async resolveRcRegionParamToIds(rcRegionParam) {
    const raw = String(rcRegionParam ?? '').trim();
    if (!raw) return [];
    if (this.isWscRegionUuid(raw)) return [raw];
    const result = await query(
      `SELECT DISTINCT c.region_id::text AS id
       FROM gd_regioncenter grc
       INNER JOIN country_rc_mapping crm ON crm.rc_id = grc.regioncenter_id
       INNER JOIN gd_countries gdc ON gdc.country_id = crm.country_id
       INNER JOIN countries c ON LOWER(TRIM(c.name)) = LOWER(TRIM(gdc.country_name))
       WHERE (grc.is_active IS NULL OR grc.is_active = true)
         AND (crm.is_active IS NULL OR crm.is_active = true)
         AND (
           LOWER(TRIM(grc.regioncenter_name)) = LOWER(TRIM($1))
           OR LOWER(TRIM(grc.regioncenter_code)) = LOWER(TRIM($1))
         )`,
      [raw]
    );
    return result.rows.map((row) => row.id).filter(Boolean);
  }

  /** Field fixes released to RC for these WSC regions (legacy / strict queue). */
  static async findAllByRcRegions(regionIds) {
    if (!regionIds || regionIds.length === 0) return [];
    const result = await query(
      `SELECT DISTINCT
        ff.*,
        r.name as region_name,
        r.code as region_code,
        vm.name as vehicle_model_name,
        vm.model_code,
        a.name as aggregate_name,
        sa.name as sub_aggregate_name,
        ${this._releaseRollupColumnsSql()}
       FROM field_fixes ff
       INNER JOIN field_fix_region_releases frr ON frr.field_fix_id = ff.id AND frr.region_id = ANY($1::uuid[]) AND frr.released_to_rc_at IS NOT NULL
       LEFT JOIN regions r ON ff.region_id = r.id
       LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
       LEFT JOIN aggregates a ON ff.aggregate_id = a.id
       LEFT JOIN sub_aggregates sa ON ff.sub_aggregate_id = sa.id
       ORDER BY ff.updated_at DESC`,
      [regionIds]
    );
    return result.rows;
  }

  /**
   * RC dashboard: field fixes touching any of the given WSC region UUIDs
   * (header region, CS region release row, or VIN/country-derived regions).
   */
  /** Shared subquery: field_fix ids touching any of the given WSC regions. */
  static _fieldFixIdsTouchingRcRegionsSql() {
    return `
      SELECT frr.field_fix_id FROM field_fix_region_releases frr
      WHERE frr.region_id = ANY($1::uuid[]) AND frr.released_to_rc_at IS NOT NULL
    `;
  }

  static async findAllAccessibleToRcRegions(regionIds) {
    if (!regionIds || regionIds.length === 0) return [];
    const inner = this._fieldFixIdsTouchingRcRegionsSql();
    const result = await query(
      `SELECT DISTINCT
        ff.*,
        r.name as region_name,
        r.code as region_code,
        vm.name as vehicle_model_name,
        vm.model_code,
        vm.category as vehicle_model_category,
        a.name as aggregate_name,
        sa.name as sub_aggregate_name,
        ${this._releaseRollupColumnsSql()},
        EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.region_id = ANY($1::uuid[])
            AND frr.released_to_rc_at IS NOT NULL
        ) AS rc_region_released_to_scope,
        EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = ff.id
            AND frr.region_id = ANY($1::uuid[])
            AND frr.released_to_gd_at IS NOT NULL
        ) AS rc_region_released_to_gd
       FROM field_fixes ff
       LEFT JOIN regions r ON ff.region_id = r.id
       LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
       LEFT JOIN aggregates a ON ff.aggregate_id = a.id
       LEFT JOIN sub_aggregates sa ON ff.sub_aggregate_id = sa.id
       WHERE ff.id IN (${inner})
       ORDER BY ff.updated_at DESC`,
      [regionIds]
    );
    return result.rows;
  }

  /**
   * GD portal: field fixes with ≥1 VIN whose resolved country matches any label in `countryLabels`
   * (lowercased names/codes from user_countries + optional header filter). Statuses in GD workflow only.
   */
  static async findAllAccessibleToGdCountries(countryLabels, selectedCountry = null) {
    const labels = (Array.isArray(countryLabels) ? countryLabels : [])
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    if (labels.length === 0) return [];
    const sel = selectedCountry != null && String(selectedCountry).trim() !== ''
      ? String(selectedCountry).trim().toLowerCase()
      : null;
    const scope = sel && labels.includes(sel) ? [sel] : labels;
    const result = await query(
      `SELECT DISTINCT
        ff.*,
        r.name as region_name,
        r.code as region_code,
        vm.name as vehicle_model_name,
        vm.model_code,
        vm.category as vehicle_model_category,
        a.name as aggregate_name,
        sa.name as sub_aggregate_name,
        ${this._releaseRollupColumnsSql()}
       FROM field_fixes ff
       LEFT JOIN regions r ON ff.region_id = r.id
       LEFT JOIN vehicle_models vm ON ff.vehicle_model_id = vm.id
       LEFT JOIN aggregates a ON ff.aggregate_id = a.id
       LEFT JOIN sub_aggregates sa ON ff.sub_aggregate_id = sa.id
       WHERE ff.status IN ('pending_gd', 'released')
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
       ORDER BY ff.updated_at DESC`,
      [scope]
    );
    return result.rows || [];
  }

  static async isAccessibleToGdCountries(fieldFixId, countryLabels) {
    const labels = (Array.isArray(countryLabels) ? countryLabels : [])
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    if (labels.length === 0) return false;
    const result = await query(
      `SELECT 1 FROM field_fixes ff
       WHERE ff.id = $1
       AND ff.status IN ('pending_gd', 'released')
       AND EXISTS (
         SELECT 1 FROM field_fix_vins fv
         LEFT JOIN vins vm2 ON UPPER(TRIM(vm2.vin)) = UPPER(TRIM(fv.vin))
         LEFT JOIN countries c ON c.id = COALESCE(fv.country_id, vm2.country_id)
         WHERE fv.field_fix_id = ff.id
         AND (
           LOWER(TRIM(COALESCE(c.name, ''))) = ANY($2::text[])
           OR LOWER(TRIM(COALESCE(c.code, ''))) = ANY($2::text[])
           OR LOWER(TRIM(COALESCE(fv.country_name_raw, ''))) = ANY($2::text[])
           OR LOWER(TRIM(COALESCE(fv.country_code_raw, ''))) = ANY($2::text[])
         )
       )
       AND (
         ff.gd_release_countries IS NULL
         OR cardinality(ff.gd_release_countries) = 0
         OR EXISTS (
           SELECT 1 FROM unnest(ff.gd_release_countries) AS g(rel)
           WHERE LOWER(TRIM(rel)) = ANY($2::text[])
         )
       )
       LIMIT 1`,
      [fieldFixId, labels]
    );
    return (result.rows || []).length > 0;
  }

  /** RC dashboard: status counts scoped to the same visibility rules as the field fix list. */
  static async countByStatusForRcRegions(regionIds) {
    if (!regionIds || regionIds.length === 0) return [];
    const inner = this._fieldFixIdsTouchingRcRegionsSql();
    const result = await query(
      `SELECT ff.status, COUNT(*)::int AS count
       FROM field_fixes ff
       WHERE ff.id IN (${inner})
       GROUP BY ff.status`,
      [regionIds]
    );
    return result.rows || [];
  }

  static async countVinTargetsMetForRcRegions(regionIds) {
    if (!regionIds || regionIds.length === 0) return 0;
    const inner = this._fieldFixIdsTouchingRcRegionsSql();
    const result = await query(
      `SELECT COUNT(*)::int AS c
       FROM field_fixes ff
       WHERE ff.id IN (${inner})
         AND ff.total_vins > 0 AND ff.completed_vins >= ff.total_vins`,
      [regionIds]
    );
    return result.rows[0]?.c ?? 0;
  }

  /** Whether a single field fix is visible to an RC user scoped to these WSC region UUIDs. */
  static async isAccessibleToRcRegions(fieldFixId, regionIds) {
    if (!fieldFixId || !regionIds || regionIds.length === 0) return false;
    const result = await query(
      `SELECT (
        EXISTS (
          SELECT 1 FROM field_fix_region_releases frr
          WHERE frr.field_fix_id = $1 AND frr.region_id = ANY($2::uuid[]) AND frr.released_to_rc_at IS NOT NULL
        )
      ) AS ok`,
      [fieldFixId, regionIds]
    );
    return Boolean(result.rows[0]?.ok);
  }

  static async findAllByRcRegion(rcRegionId) {
    return this.findAllByRcRegions([rcRegionId]);
  }

  static async insertApprovalHistory(fieldFixId, step, role, action, remarks, actedBy, client = null) {
    const queryFn = client ? client.query.bind(client) : query;
    await queryFn(
      `INSERT INTO field_fix_approval_history (field_fix_id, step, role, action, remarks, acted_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [fieldFixId, step, role, action, remarks || null, actedBy || null]
    );
  }

  /**
   * Insert an approval history row only if no row already exists for the given
   * (field_fix_id, step, action) tuple. Used for release transitions
   * (CS-HQ -> RC, RC -> GD, final Released) so the timeline records the first
   * transition timestamp without duplicating rows on retries.
   */
  static async insertApprovalHistoryIfMissing(fieldFixId, step, role, action, remarks, actedBy, client = null) {
    const queryFn = client ? client.query.bind(client) : query;
    const existing = await queryFn(
      `SELECT 1 FROM field_fix_approval_history
       WHERE field_fix_id = $1 AND step = $2 AND action = $3
       LIMIT 1`,
      [fieldFixId, step, action]
    );
    if (existing.rows && existing.rows.length > 0) {
      return false;
    }
    await queryFn(
      `INSERT INTO field_fix_approval_history (field_fix_id, step, role, action, remarks, acted_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [fieldFixId, step, role, action, remarks || null, actedBy || null]
    );
    return true;
  }

  /** Distinct user ids assigned any of the given role codes (for reminders / handoff notifications). */
  static async findUserIdsByRoleCodes(roleCodes) {
    const codes = (Array.isArray(roleCodes) ? roleCodes : []).filter(Boolean);
    if (codes.length === 0) return [];
    const result = await query(
      `SELECT DISTINCT ur.user_id
       FROM user_roles ur
       INNER JOIN roles r ON r.id = ur.role_id
       WHERE r.code = ANY($1::text[])`,
      [codes]
    );
    return (result.rows || []).map((row) => row.user_id).filter((id) => id != null);
  }
}

