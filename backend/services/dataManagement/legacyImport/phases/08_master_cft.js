/*
 * Phase 8 — Code Generation is NOT migrated from FFP 1.0.
 *
 * FFP 1.0 did not have a code-generation module, and the Oracle dump
 * carries none of the FFP 2.0 fields a `master_cft_data` row needs to
 * become `is_complete = TRUE`:
 *   - `kit_part_number`        (assigned by FFP 2.0's kit-part sequence generator)
 *   - `mftbc_accounting_order` (allocated from the Code Gen module)
 *   - `vehicle_model_id`       (deeper than FFP 1.0's free-form VEHICLE_MODEL text)
 *   - `region_id`              (FFP 1.0 stored a region center, not the FFP 2.0 region UUID)
 *   - `wsc_code`               (set on `field_fixes` itself by phase 10)
 *
 * Earlier iterations of this phase wrote one incomplete stub row per
 * migrated field fix. Those rows could never reach `is_complete` and
 * polluted both the Code Generation list and the CFT-selector dropdown
 * on Create Field Fix. They are dropped by migration 078; this phase
 * no longer creates new ones.
 *
 * The phase entry stays in the orchestrator's PHASES array so that run
 * history + per-phase progress UI remain stable; the body simply
 * records "skipped" for the operator.
 */

export default async function phase08_master_cft(ctx) {
  const { state, fieldFixByLegacyId } = ctx;
  await state.setPhaseTotal(1);
  await state.bumpPhaseProgress(1);
  await state.setPhaseSummary({
    skipped: 'code generation is not migrated from FFP 1.0',
    field_fixes_seen: fieldFixByLegacyId.size,
    note: 'master_cft_data rows are now created exclusively via the Code Generation module',
  });
}
