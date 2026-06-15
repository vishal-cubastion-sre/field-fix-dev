# D2S dashboard KPI ingest (Azure Blob file sharing)

Loads weekly distributor × material allocation data from Azure Blob into `d2s_parts_allocations` for the Parts dashboard (`DashboardPartsService`).

This is **separate** from the outbound D2S CPI upload API (code generation). See [d2s-api.md](./d2s-api.md).

## Blob layout

| Setting | Default |
|---------|---------|
| Container | `d2s` |
| Prefix | `d2s/` |
| File pattern | `FFP_KPI_Data_YYYYMMDDHHMMSS.xlsx` |

Example blob path: `d2s/FFP_KPI_Data_20260528153327.xlsx`

The ingest job picks the **latest** `FFP_KPI_Data_*.xlsx` under the prefix by `lastModified` (then by name). Files under `d2s-old/` are ignored when a current-week file exists in `d2s/`.

## Excel columns

| Excel | Database |
|-------|----------|
| Customer | `sold_to_code` |
| Name | `customer_name` |
| Material | `kit_part_number` |
| Possible Order Qty | `possible_order_qty` |
| Orders Created Qty | `orders_created_qty` |
| Allocated Quantity | `allocated_qty` |
| Total Shipment Qty | `total_shipment_qty` |
| Recall Quantity | `recall_qty` |
| Dealer Stock Quantit(y) | `dealer_stock_qty` |
| Changed On | `changed_on` |
| Changed by | `changed_by` |

Rows are stored with `source = 'd2s_blob'`. Each successful run **deletes** prior `d2s_blob` rows and reloads the full snapshot. Manual CSV imports (other `source` values) are kept.

## Configuration

```env
AZURE_D2S_BLOB_CONNECTION_STRING=   # dev only; use managed identity in Azure when available
AZURE_D2S_BLOB_CONTAINER=d2s
AZURE_D2S_BLOB_PREFIX=d2s/
D2S_BLOB_INGEST_ENABLED=true
D2S_BLOB_INGEST_ON_STARTUP=true
D2S_BLOB_INGEST_CRON=0 3 * * 1
```

## Triggers

1. **Startup** — when enabled and `D2S_BLOB_INGEST_ON_STARTUP` is not `false`; skips if blob unchanged.
2. **Cron** — `D2S_BLOB_INGEST_CRON` (default Monday 03:00).
3. **Manual API** — `POST /api/data-management/d2s-kpi/ingest` with optional `{ "force": true }`.
4. **CLI** — `npm run ingest:d2s-kpi` (`--force` to re-import same blob).

Status: `GET /api/data-management/d2s-kpi/status` (Data Management) or `GET /api/dashboard/d2s-kpi/status` (dashboard, same payload).

Dashboard parts allocation UI uses **only** rows with `source = 'd2s_blob'`. Manual sync from the Parts tab: **Fetch latest** → `POST /api/dashboard/d2s-kpi/ingest` with `{ "force": true }`.

## Audit

Runs are recorded in `d2s_kpi_ingestion_runs` (migration `084`).

## Dashboard join

`d2s_parts_allocations` is joined to `sold_to_country_map` on `sold_to_code` for per-country rollups. New distributors in the KPI file need a country mapping entry to appear under a country (otherwise they aggregate under unmapped).
