# Dashboard Demo Data Runbook

Step-by-step commands to load the `ffp_dashboard_demo_csv_pack.zip` into a local Field Fix Portal database, validate the rollups against the expected metrics, and smoke-test the dashboard endpoints.

> All `node` and `npm` commands are run from `backend/`.
> The script auto-detects the ZIP at, in order:
> 1. `./ffp_dashboard_demo_csv_pack.zip` (cwd, e.g. `backend/`)
> 2. repo root `ffp_dashboard_demo_csv_pack.zip`
> 3. `~/Downloads/ffp_dashboard_demo_csv_pack.zip`
>
> Override by passing a path argument.

---

## 1) Apply migrations (includes the new claim-sync staging table)

```bash
cd backend
npm run migrate
```

Look for: `Applying migration: 075_falcon_fieldfixportal_claim_sync_stage…`. The migration is idempotent; re-running is safe.

> If you see `Migration 059_vehicle_models_segment_codes failed: duplicate key value violates unique constraint "kit_part_sequences_model_code_key"`, ignore it — it is a pre-existing local-only issue and does **not** block the demo import. The importer is schema-resilient and will simply drop the `segment_code` column for `vehicle_models` if your DB does not have it yet.

## 2) (Optional) Dry run the importer

A dry run parses every CSV, runs all upserts inside a single transaction, and **rolls back** at the end. Use this to confirm schema compatibility without touching data.

```bash
cd backend
node scripts/import_dashboard_demo_csv_pack.js --dry-run
# or with explicit path:
node scripts/import_dashboard_demo_csv_pack.js ~/Downloads/ffp_dashboard_demo_csv_pack.zip --dry-run
```

## 3) Import the demo pack

```bash
cd backend
npm run seed:dashboard-demo
# or with explicit path:
node scripts/import_dashboard_demo_csv_pack.js ~/Downloads/ffp_dashboard_demo_csv_pack.zip
```

Expected output (counts may vary by pack version):

```
Importing demo pack: …/ffp_dashboard_demo_csv_pack.zip
  ✓ 01_regions.csv                               (6 rows)
  ✓ 02_countries.csv                             (15 rows)
  …
  ✓ 25_falcon_fieldfixportal_claim_sync.csv      (52 rows)
  · skipping 26_expected_dashboard_rollup.csv (documentation/validation only)
  · skipping 27_api_field_mapping.csv (documentation/validation only)
Resyncing serial sequences…
Import complete — N rows processed across 27 files.
```

Notes:
- Every table uses `INSERT … ON CONFLICT DO UPDATE` with the natural conflict key (`code`, `email`, `(region_id, code)`, `country_id` for `country_rc_mapping`, `(field_fix_id, vin)`, etc.). Re-running the import is idempotent.
- **Existing rows are preserved.** Reference tables (regions, countries, vehicle_models, aggregates, sub_aggregates, users, roles, …) are upserted by *natural key* and the existing primary key is kept. The importer builds a CSV-ID → DB-ID remap and rewrites FK columns in dependent rows on the fly, so any field-fixes that already exist in your DB remain intact and the new demo field-fixes are wired to the correct live IDs.
- **Schema-resilient.** CSV columns that are not yet present in the live DB are silently dropped with a single warning per column set (e.g. `vehicle_models.segment_code` or `field_fixes.source_of_supply` on older schemas). Missing destination tables — including `falcon_fieldfixportal_claim_sync_stage` if migration 075 hasn't been applied — are detected and the file is skipped rather than aborting the run.
- SERIAL/BIGSERIAL sequences are realigned at the end so future inserts don't collide with the explicit IDs from the CSVs.

## 4) Validate dashboard rollups against the expected CSV

```bash
cd backend
npm run validate:dashboard-demo
```

What it checks (per `cft_number`):
- `planned_budget_total_jpy`, `falcon_expense_*_jpy`, `falcon_expense_total_jpy`, `budget_balance_jpy`
- `affected_vins`, `falcon_completed_vins`, `pct_completion`
- `d2s_total_possible_qty`, `d2s_orders_created_qty`, `d2s_allocated_qty`, `d2s_total_shipment_qty`
- `falcon_part_consumed_rows` (= total falcon work-order rows for the CFT)
- `parts_balance_possible_minus_consumed`
- `countries` — per-CFT affected-VIN breakdown (`CC:N|CC:N`), order-independent

Date-relative metrics (`completed_last_30/60/90_days`) are skipped by default because the CSV is pinned at a fixed reference date. Pass `--strict` to enforce them.

Exit code 0 ⇒ PASS, non-zero ⇒ FAIL with per-CFT diffs.

## 5) Smoke-test dashboard endpoints

Start the backend in one terminal:

```bash
cd backend
npm run dev
```

In another terminal, grab a JWT for the demo admin (or any of the seeded users from `07_users.csv`) via your usual login flow, then exercise the endpoints:

```bash
TOKEN=… # JWT for demo admin
BASE=http://localhost:3000/api/dashboard

curl -s -H "Authorization: Bearer $TOKEN" $BASE/stats              | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/recent-activity    | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/recent-remarks     | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/vin-trend          | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/campaign-progress  | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/budget-overview    | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/parts-overview     | jq
curl -s -H "Authorization: Bearer $TOKEN" $BASE/preparation-status | jq
```

Cross-check the response field names against `27_api_field_mapping.csv` inside the ZIP.

## 6) Re-running / refreshing

The whole pipeline is safe to re-run:

```bash
cd backend
npm run migrate
npm run seed:dashboard-demo
npm run validate:dashboard-demo
```

Because every upsert is keyed on a natural unique constraint, repeated runs converge to the latest CSV state without producing duplicate rows.

## 7) Falcon claim-sync staging table

The pack ships `25_falcon_fieldfixportal_claim_sync.csv`, a legacy Falcon-style completions/claims feed that the runtime portal does not yet consume.

- Migration: `075_falcon_fieldfixportal_claim_sync_stage.sql`
- Table: `falcon_fieldfixportal_claim_sync_stage`
- Conflict key: `(vin, field_fix_code, claim_number)`
- Inspection: `SELECT * FROM falcon_fieldfixportal_claim_sync_stage ORDER BY ingested_at DESC LIMIT 20;`

This decouples ingestion from runtime mapping; once the claim contract is finalised, an ETL step can join this staging table back into the field-fix domain.
