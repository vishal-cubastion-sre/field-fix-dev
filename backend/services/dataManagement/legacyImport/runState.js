/*
 * runState.js — RunState helper used by every phase to update progress
 * + persist errors against a `legacy_migration_runs` row.
 *
 * Phases call:
 *   await state.beginPhase('field_fixes', 'Field Fix headers');
 *   await state.setPhaseTotal(670);
 *   ...inside loop...
 *   await state.bumpPhaseProgress(1);
 *   ...on row failure...
 *   await state.recordError({ source_table, source_pk, error_code, error_data });
 *   ...
 *   await state.finishPhase({ summary: { … } });
 *
 * Progress updates are throttled to one DB write per 750 ms (or when a
 * phase begins / finishes) so the orchestrator never floods Postgres
 * with row-by-row updates while streaming 494 MB files.
 */

import pool from '../../../config/database.js';

const FLUSH_INTERVAL_MS = 750;

export class RunState {
  constructor(runId) {
    this.runId = runId;
    this.phases = [];
    this.currentPhase = null;
    this.cancelRequested = false;
    this._dirty = false;
    this._lastFlushAt = 0;
    this._flushPromise = null;
  }

  static async create({ userId, ffpDump, dump12 }) {
    const res = await pool.query(
      `INSERT INTO legacy_migration_runs
        (started_by, status, ffp_dump_filename, ffp_dump_size, dump12_filename, dump12_size, phases)
       VALUES ($1, 'pending', $2, $3, $4, $5, '[]'::jsonb)
       RETURNING id`,
      [
        userId ?? null,
        ffpDump?.filename ?? null,
        ffpDump?.size ?? null,
        dump12?.filename ?? null,
        dump12?.size ?? null,
      ]
    );
    return new RunState(res.rows[0].id);
  }

  static async load(runId) {
    const res = await pool.query(
      `SELECT id, phases, status, cancel_requested
         FROM legacy_migration_runs WHERE id = $1`,
      [runId]
    );
    if (!res.rowCount) return null;
    const s = new RunState(res.rows[0].id);
    s.phases = Array.isArray(res.rows[0].phases) ? res.rows[0].phases : [];
    s.cancelRequested = !!res.rows[0].cancel_requested;
    return s;
  }

  async setStatus(status, extra = {}) {
    const fields = ['status = $2', 'updated_at = NOW()'];
    const params = [this.runId, status];
    if (extra.workdir !== undefined) {
      fields.push(`workdir = $${params.length + 1}`);
      params.push(extra.workdir);
    }
    if (extra.error !== undefined) {
      fields.push(`error_message = $${params.length + 1}`);
      params.push(extra.error || null);
    }
    if (extra.finished) {
      fields.push(`finished_at = NOW()`);
    }
    await pool.query(
      `UPDATE legacy_migration_runs SET ${fields.join(', ')} WHERE id = $1`,
      params
    );
  }

  async refreshCancelFlag() {
    const r = await pool.query(
      `SELECT cancel_requested FROM legacy_migration_runs WHERE id = $1`,
      [this.runId]
    );
    this.cancelRequested = !!(r.rows[0] && r.rows[0].cancel_requested);
    return this.cancelRequested;
  }

  async beginPhase(key, label) {
    const existing = this.phases.find((p) => p.key === key);
    if (existing) {
      existing.status = 'running';
      existing.started_at = new Date().toISOString();
      existing.finished_at = null;
      existing.processed = 0;
      existing.total = existing.total ?? null;
      existing.errors = 0;
      existing.summary = null;
      this.currentPhase = existing;
    } else {
      const phase = {
        key,
        label,
        status: 'running',
        processed: 0,
        total: null,
        errors: 0,
        summary: null,
        started_at: new Date().toISOString(),
        finished_at: null,
      };
      this.phases.push(phase);
      this.currentPhase = phase;
    }
    await pool.query(
      `UPDATE legacy_migration_runs
         SET current_phase = $2, phases = $3::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [this.runId, key, JSON.stringify(this.phases)]
    );
  }

  async setPhaseTotal(total) {
    if (!this.currentPhase) return;
    this.currentPhase.total = total;
    this._dirty = true;
    await this._maybeFlush(true);
  }

  async bumpPhaseProgress(by = 1) {
    if (!this.currentPhase) return;
    this.currentPhase.processed = (this.currentPhase.processed || 0) + by;
    this._dirty = true;
    await this._maybeFlush(false);
  }

  async recordError({ source_table = null, source_pk = null, row_index = null, error_code = null, error_data }) {
    const phaseKey = this.currentPhase?.key || 'unknown';
    await pool.query(
      `INSERT INTO legacy_migration_run_errors
         (run_id, phase, source_table, source_pk, row_index, error_code, error_data)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        this.runId,
        phaseKey,
        source_table,
        source_pk == null ? null : String(source_pk),
        row_index,
        error_code,
        JSON.stringify(error_data || {}),
      ]
    );
    if (this.currentPhase) {
      this.currentPhase.errors = (this.currentPhase.errors || 0) + 1;
      this._dirty = true;
    }
  }

  async finishPhase({ summary = null, status = 'success' } = {}) {
    if (!this.currentPhase) return;
    // Idempotent: if a phase already finished itself (e.g. to attach a
    // summary), the orchestrator's wrap-up finishPhase() should not
    // overwrite a 'failed' status with 'success'.
    if (this.currentPhase.status === 'failed') return;
    this.currentPhase.status = status;
    this.currentPhase.finished_at = new Date().toISOString();
    if (summary) this.currentPhase.summary = summary;
    this._dirty = true;
    await this._maybeFlush(true);
  }

  async setPhaseSummary(summary) {
    if (!this.currentPhase) return;
    this.currentPhase.summary = summary;
    this._dirty = true;
    await this._maybeFlush(true);
  }

  async failPhase(error) {
    if (!this.currentPhase) return;
    this.currentPhase.status = 'failed';
    this.currentPhase.finished_at = new Date().toISOString();
    this.currentPhase.summary = { error: String(error?.message || error) };
    this._dirty = true;
    await this._maybeFlush(true);
  }

  async setValidationReport(report) {
    await pool.query(
      `UPDATE legacy_migration_runs
         SET validation_report = $2::jsonb, updated_at = NOW()
       WHERE id = $1`,
      [this.runId, JSON.stringify(report)]
    );
  }

  async _maybeFlush(force) {
    if (!this._dirty) return;
    const now = Date.now();
    if (!force && now - this._lastFlushAt < FLUSH_INTERVAL_MS) return;
    if (this._flushPromise) return;
    this._flushPromise = (async () => {
      try {
        await pool.query(
          `UPDATE legacy_migration_runs
             SET phases = $2::jsonb, updated_at = NOW()
           WHERE id = $1`,
          [this.runId, JSON.stringify(this.phases)]
        );
        this._lastFlushAt = Date.now();
        this._dirty = false;
      } finally {
        this._flushPromise = null;
      }
    })();
    await this._flushPromise;
  }
}

export default RunState;
