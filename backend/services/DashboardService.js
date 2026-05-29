import pool from '../config/database.js';
import { FieldFixModel } from '../models/FieldFixModel.js';
import { FieldFixService } from './FieldFixService.js';

/**
 * Dashboard stats and activity for FFP dashboard designs.
 * Supports QM, CS-HQ, RC, and GD views with real field_fixes and approval history data.
 */

/** Status groups for dashboard KPIs */
const NEW_RELEASED_STATUSES = ['pending_fa_staff', 'pending_pst_l4', 'pending_qm_l4', 'pending_qm_l3', 'pending_cshq', 'pending_cs_approval']; // in approval pipeline
const IN_PROGRESS_STATUSES = ['pending_rc', 'pending_gd']; // with RC/GD
const COMPLETED_STATUSES = ['released'];
const ON_HOLD_STATUSES = ['hold'];

export class DashboardService {
  /**
   * Get counts by status for KPI cards.
   * @param {string|null} rcRegionId - If set (RC user), filter by region
   */
  static async getStats(rcRegionId = null, user = null) {
    const emptyStats = () => ({
      newReleased: 0,
      completed: 0,
      inProgress: 0,
      onHold: 0,
      total: 0,
      byStatus: {},
      releasedToMarket: 0,
      inApprovalPipeline: 0,
      yetToStart: 0,
      vinTargetsMet: 0,
    });

    const rcScopeIds = await FieldFixService.resolveRcStatsRegionIds(user, rcRegionId);
    if (rcScopeIds !== null) {
      if (rcScopeIds.length === 0) {
        return emptyStats();
      }
      const statusRows = await FieldFixModel.countByStatusForRcRegions(rcScopeIds);
      const byStatus = Object.fromEntries(statusRows.map((r) => [r.status, r.count]));
      const newReleased = NEW_RELEASED_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const completed = COMPLETED_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const inProgress = IN_PROGRESS_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const onHold = ON_HOLD_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const total = statusRows.reduce((sum, r) => sum + r.count, 0);
      const releasedToMarket = byStatus.released || 0;
      const draftCount = byStatus.draft || 0;
      const returnedCount =
        (byStatus.returned_to_creator || 0) + (byStatus.returned || 0);
      const yetToStart = draftCount + returnedCount;
      let vinTargetsMet = 0;
      try {
        vinTargetsMet = await FieldFixModel.countVinTargetsMetForRcRegions(rcScopeIds);
      } catch {
        vinTargetsMet = 0;
      }
      return {
        newReleased,
        completed,
        inProgress,
        onHold,
        total,
        byStatus,
        releasedToMarket,
        inApprovalPipeline: newReleased,
        yetToStart,
        vinTargetsMet,
      };
    }

    const client = await pool.connect();
    try {
      let result;
      let regionIds = null;
      if (rcRegionId) {
        regionIds = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
        if (regionIds.length === 0) {
          return emptyStats();
        }
        result = await client.query(
          `SELECT status, COUNT(*)::int AS count
           FROM field_fixes ff
           INNER JOIN field_fix_region_releases frr ON frr.field_fix_id = ff.id AND frr.region_id = ANY($1::uuid[]) AND frr.released_to_rc_at IS NOT NULL
           GROUP BY status`,
          [regionIds]
        );
      } else {
        result = await client.query(
          `SELECT status, COUNT(*)::int AS count FROM field_fixes GROUP BY status`
        );
      }

      const byStatus = Object.fromEntries(result.rows.map((r) => [r.status, r.count]));

      const newReleased = NEW_RELEASED_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const completed = COMPLETED_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const inProgress = IN_PROGRESS_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const onHold = ON_HOLD_STATUSES.reduce((sum, s) => sum + (byStatus[s] || 0), 0);
      const total = result.rows.reduce((sum, r) => sum + r.count, 0);

      const releasedToMarket = byStatus.released || 0;
      const draftCount = byStatus.draft || 0;
      const returnedCount =
        (byStatus.returned_to_creator || 0) + (byStatus.returned || 0);
      const yetToStart = draftCount + returnedCount;

      let vinTargetsMet = 0;
      try {
        const vinRes = rcRegionId && regionIds?.length
          ? await client.query(
              `SELECT COUNT(*)::int AS c
               FROM field_fixes ff
               INNER JOIN field_fix_region_releases frr
                 ON frr.field_fix_id = ff.id AND frr.region_id = ANY($1::uuid[]) AND frr.released_to_rc_at IS NOT NULL
               WHERE ff.total_vins > 0 AND ff.completed_vins >= ff.total_vins`,
              [regionIds]
            )
          : await client.query(
              `SELECT COUNT(*)::int AS c FROM field_fixes
               WHERE total_vins > 0 AND completed_vins >= total_vins`
            );
        vinTargetsMet = vinRes.rows[0]?.c ?? 0;
      } catch {
        vinTargetsMet = 0;
      }

      return {
        newReleased,
        completed,
        inProgress,
        onHold,
        total,
        byStatus,
        releasedToMarket,
        inApprovalPipeline: newReleased,
        yetToStart,
        vinTargetsMet,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Recent activity from approval history (remarks + approvals/returns).
   * Last 20 entries with field_fix name for display.
   */
  static async getRecentActivity(limit = 20) {
    try {
      const result = await pool.query(
        `SELECT
           h.id,
           h.field_fix_id,
           h.step,
           h.role,
           h.action,
           h.remarks,
           h.acted_at,
           h.acted_by,
           h.created_at,
           ff.name AS field_fix_name,
           ff.wsc_code,
           ff.ff_qm_code_number
         FROM field_fix_approval_history h
         JOIN field_fixes ff ON ff.id = h.field_fix_id
         ORDER BY h.acted_at DESC NULLS LAST, h.created_at DESC
         LIMIT $1`,
        [limit]
      );
      return result.rows.map((row) => ({
        id: row.id,
        fieldFixId: row.field_fix_id,
        fieldFixName: row.field_fix_name,
        wscCode: row.wsc_code,
        qmCode: row.ff_qm_code_number,
        step: row.step,
        role: row.role,
        action: row.action,
        remarks: row.remarks,
        actedAt: row.acted_at,
        actedBy: row.acted_by,
        createdAt: row.created_at,
      }));
    } catch (err) {
      return [];
    }
  }

  /**
   * Recent remarks only (entries that have remarks text). For "Recent Remarks" widget.
   */
  static async getRecentRemarks(limit = 10) {
    try {
      const result = await pool.query(
        `SELECT
           h.id,
           h.field_fix_id,
           h.role,
           h.action,
           h.remarks,
           h.acted_at,
           h.acted_by,
           ff.name AS field_fix_name
         FROM field_fix_approval_history h
         JOIN field_fixes ff ON ff.id = h.field_fix_id
         WHERE h.remarks IS NOT NULL AND TRIM(h.remarks) <> ''
         ORDER BY h.acted_at DESC NULLS LAST
         LIMIT $1`,
        [limit]
      );
      return result.rows.map((row) => ({
        id: row.id,
        fieldFixId: row.field_fix_id,
        fieldFixName: row.field_fix_name,
        role: row.role,
        action: row.action,
        remarks: row.remarks,
        actedAt: row.acted_at,
        actedBy: row.acted_by,
      }));
    } catch (err) {
      return [];
    }
  }

  /**
   * VIN completion trend: aggregate completed_vins / total_vins by month (for charts).
   */
  static async getVinTrend(months = 6) {
    try {
      const result = await pool.query(
        `SELECT
           DATE_TRUNC('month', ff.updated_at) AS month,
           SUM(ff.total_vins)::int AS total_vins,
           SUM(ff.completed_vins)::int AS completed_vins
         FROM field_fixes ff
         WHERE ff.updated_at >= NOW() - make_interval(0, $1::int)
           AND ff.total_vins > 0
         GROUP BY DATE_TRUNC('month', ff.updated_at)
         ORDER BY month ASC`,
        [months]
      );
      return result.rows.map((r) => ({
        month: r.month,
        totalVins: Number(r.total_vins) || 0,
        completedVins: Number(r.completed_vins) || 0,
        value: r.total_vins ? Math.round((Number(r.completed_vins) / Number(r.total_vins)) * 100) : 0,
      }));
    } catch (err) {
      return [];
    }
  }

  /**
   * Campaign progress: counts by campaign_type for chart.
   */
  static async getCampaignProgress() {
    try {
      const result = await pool.query(
        `SELECT campaign_type, COUNT(*)::int AS count FROM field_fixes GROUP BY campaign_type`
      );
      return result.rows.map((r) => ({ name: r.campaign_type, count: r.count }));
    } catch (err) {
      return [];
    }
  }

  /**
   * Field Fix Preparation Status: rolling N-month aggregations powering both
   * "Completed Field Fixes Overview" and "Lead Time Status" charts.
   *
   * Bucket key = month of `field_fixes.created_at` (rolling window aligned to
   * the current month end). Per spec:
   *   - completed     = FF created in month with status IN ('released','archived')
   *   - pending       = FF created in month with status NOT IN ('released','archived')
   *   - newTopics     = FF created in month (total)
   * Lead-time series is bucketed by completion month and equals
   *   AVG(completion_date - qm_release_date) where:
   *   - completion_date = MAX(field_fix_vins.completion_date) per FF, or
   *     ff.updated_at::date when status IN ('released','archived') and no VIN
   *     completion exists yet (ensures completed FFs always contribute a value).
   */
  static async getPreparationStatus({ months = 12, rcRegionId = null, user = null } = {}) {
    const TARGET_LEAD_TIME_DAYS = 90;
    const BELOW_TARGET_THRESHOLD_DAYS = 80;
    const safeMonths = Math.min(Math.max(1, parseInt(months, 10) || 12), 24);

    const buildEmptyMonths = () => {
      const now = new Date();
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (safeMonths - 1), 1));
      const out = [];
      for (let i = 0; i < safeMonths; i += 1) {
        const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
        const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        const monthLabel = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
        out.push({
          monthKey,
          monthLabel,
          completed: 0,
          pending: 0,
          newTopics: 0,
          leadTimeDays: 0,
        });
      }
      return out;
    };

    const emptyResponse = () => ({
      months: buildEmptyMonths(),
      summary: {
        totalFieldFix: 0,
        completed: 0,
        pending: 0,
        newTopics: 0,
        avgLeadTimeDays: 0,
        belowTargetCount: 0,
        aboveTargetCount: 0,
        targetLeadTimeDays: TARGET_LEAD_TIME_DAYS,
      },
    });

    let rcScopeIds = null;
    try {
      rcScopeIds = await FieldFixService.resolveRcStatsRegionIds(user, rcRegionId);
    } catch {
      rcScopeIds = null;
    }
    if (rcScopeIds !== null && rcScopeIds.length === 0) {
      return emptyResponse();
    }

    try {
      const params = [safeMonths];
      let scopeJoin = '';
      let scopeWhere = '';
      if (rcScopeIds && rcScopeIds.length > 0) {
        params.push(rcScopeIds);
        scopeJoin = `
          INNER JOIN field_fix_region_releases frr
            ON frr.field_fix_id = ff.id
           AND frr.region_id = ANY($2::uuid[])
           AND frr.released_to_rc_at IS NOT NULL`;
      } else if (rcRegionId) {
        const rcIds = await FieldFixModel.resolveRcRegionParamToIds(rcRegionId);
        if (!rcIds.length) return emptyResponse();
        params.push(rcIds);
        scopeJoin = `
          INNER JOIN field_fix_region_releases frr
            ON frr.field_fix_id = ff.id
           AND frr.region_id = ANY($2::uuid[])
           AND frr.released_to_rc_at IS NOT NULL`;
      }

      const sql = `
        WITH months AS (
          SELECT generate_series(
            (date_trunc('month', NOW()) - make_interval(months => $1::int - 1))::date,
            date_trunc('month', NOW())::date,
            INTERVAL '1 month'
          )::date AS month_start
        ),
        ff_with_completion AS (
          SELECT
            ff.id,
            ff.qm_release_date,
            ff.status,
            ff.created_at::date AS created_at,
            -- "Completion" of the FF preparation cycle.
            --
            -- For LEGACY FFs (migrated from FFP 1.0) updated_at is the
            -- import timestamp, not the actual completion moment — using
            -- it would bucket every legacy completion into the import
            -- month and collapse the lead-time line to a single point.
            -- Prefer, in order: per-VIN completion (MAX), the legacy
            -- archive date, the legacy first-claim date, and finally
            -- updated_at for native FFs without any legacy metadata.
            CASE
              WHEN ff.status IN ('released','archived')
                THEN COALESCE(
                  (SELECT MAX(fv.completion_date)::date
                     FROM field_fix_vins fv
                    WHERE fv.field_fix_id = ff.id),
                  lmd.legacy_archived_date::date,
                  lmd.legacy_first_claim_date,
                  ff.updated_at::date
                )::date
              ELSE NULL
            END AS completion_date
          FROM field_fixes ff
          LEFT JOIN legacy_field_fix_metadata lmd ON lmd.field_fix_id = ff.id
          ${scopeJoin}
          ${scopeWhere}
        )
        SELECT
          TO_CHAR(m.month_start, 'YYYY-MM') AS month_key,
          TO_CHAR(m.month_start, 'Mon')     AS month_label,
          COALESCE(SUM(CASE
            WHEN date_trunc('month', ff.created_at)::date = m.month_start
             AND ff.status IN ('released','archived')
            THEN 1 END), 0)::int AS completed,
          COALESCE(SUM(CASE
            WHEN date_trunc('month', ff.created_at)::date = m.month_start
             AND ff.status NOT IN ('released','archived')
            THEN 1 END), 0)::int AS pending,
          COALESCE(SUM(CASE
            WHEN date_trunc('month', ff.created_at)::date = m.month_start
            THEN 1 END), 0)::int AS new_topics,
          COALESCE(ROUND(AVG(CASE
            WHEN ff.completion_date IS NOT NULL
             AND ff.qm_release_date IS NOT NULL
             AND date_trunc('month', ff.completion_date)::date = m.month_start
            THEN GREATEST(ff.completion_date - ff.qm_release_date, 0)
          END))::int, 0) AS lead_time_days
        FROM months m
        LEFT JOIN ff_with_completion ff ON TRUE
        GROUP BY m.month_start
        ORDER BY m.month_start ASC
      `;

      const result = await pool.query(sql, params);

      const monthsRows = result.rows.map((r) => ({
        monthKey: r.month_key,
        monthLabel: r.month_label,
        completed: Number(r.completed) || 0,
        pending: Number(r.pending) || 0,
        newTopics: Number(r.new_topics) || 0,
        leadTimeDays: Number(r.lead_time_days) || 0,
      }));

      const completedTotal = monthsRows.reduce((a, b) => a + b.completed, 0);
      const pendingTotal = monthsRows.reduce((a, b) => a + b.pending, 0);
      const newTopicsTotal = monthsRows.reduce((a, b) => a + b.newTopics, 0);
      const leadTimeMonths = monthsRows.filter((m) => m.leadTimeDays > 0);
      const avgLeadTimeDays = leadTimeMonths.length
        ? Math.round(leadTimeMonths.reduce((a, b) => a + b.leadTimeDays, 0) / leadTimeMonths.length)
        : 0;
      const belowTargetCount = monthsRows.filter((m) => m.leadTimeDays > 0 && m.leadTimeDays < BELOW_TARGET_THRESHOLD_DAYS).length;
      const aboveTargetCount = monthsRows.filter((m) => m.leadTimeDays > TARGET_LEAD_TIME_DAYS).length;

      return {
        months: monthsRows,
        summary: {
          totalFieldFix: completedTotal + pendingTotal,
          completed: completedTotal,
          pending: pendingTotal,
          newTopics: newTopicsTotal,
          avgLeadTimeDays,
          belowTargetCount,
          aboveTargetCount,
          targetLeadTimeDays: TARGET_LEAD_TIME_DAYS,
        },
      };
    } catch (err) {
      return emptyResponse();
    }
  }
}
