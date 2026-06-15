# Falcon outbound JSON APIs (FFP → Falcon)

Task **10275** defines two **outbound** REST endpoints used when QM submits a field fix from FFP. These are **not** the same integration path as dashboard Falcon file-sharing data.

## Separation from dashboard / file-sharing

| Concern | Mechanism | Tables / routes |
|--------|-----------|-----------------|
| **Submit / update field fix** | API #1 JSON POST | `POST /api/field-fixes/falcon/sync`, `POST /api/field-fixes/:id/falcon/sync` |
| **Validate VIN list** | API #2 JSON POST | `POST /api/field-fixes/falcon/validate-vins` |
| **Dashboard parts consumed / budget** | CSV / legacy file ingest | `falcon_work_orders`, `falcon_work_order_costs`, `d2s_parts_allocations` |
| **Claim sync staging (legacy batch)** | CSV import in Data Management | `falcon_fieldfixportal_claim_sync_stage` |
| **Local dev XML/CSV mocks** | In-process mock | `/falcon/ffp/vin-list`, `/falcon/grp10/FFP/...` — see [falcon-mock.md](./falcon-mock.md) |

Do **not** route dashboard loaders through the JSON submission APIs, and do **not** expect `falcon/sync` to populate `falcon_work_orders`.

## API #1 — Initial field fix setup

- **POST** `{FALCON_API_BASE_URL}/rest/service/fieldFixSubmission`
- **Content-Type:** `application/json`
- **Auth:** Web session cookie after form login (`FALCON_API_USERNAME` / `FALCON_API_PASSWORD` via `/login.action` → `/authenticateUser`). HTTP Basic alone is not accepted on UAT.
- **Source:** Task **10275** (UAT2); official sample uses `fieldFixCode: "A0001958"` (Falcon-assigned style identifier).

Creates the field fix in Falcon (parts, labor, services, documents, optional chassis list).

## API #2 — Field fix VIN association

- **POST** `{FALCON_API_BASE_URL}/rest/service/fieldFixVinAssociation`
- **Content-Type:** `application/json`
- **Auth:** Web session cookie (same as API #1)

**Request example:**

```json
{
  "fieldFixCode": "A0001958",
  "chassisSelection": {
    "selectionMethod": "UPLOAD_LIST",
    "action": "ADD",
    "chassisNumbers": [
      "FK71R  0700550",
      "FK71R  0700551",
      "FK71R  0702321"
    ]
  }
}
```

**Response example:**

```json
{
  "vinAssociationResult": {
    "successVins": [
      "FK71R  0700550",
      "FK71R  0700551",
      "FK71R  0702321"
    ],
    "totalSuccess": 3,
    "failedVins": [],
    "fieldFixCode": "A0001958",
    "totalFailed": 0,
    "totalSubmitted": 3
  }
}
```

Called from **Validate VIN list (Falcon)** in the create flow (`action: ADD`). Requires the field fix to exist in Falcon first (`falcon_field_fix_code` on the persisted record after a successful API #1 sync). The UI enables this button only when `falcon_sync_status` is `success` or `partial` (or `falcon_synced === true`), a Falcon code is present, and `GET /api/field-fixes/falcon/config` reports `falcon_api_configured: true`. Chassis strings are sent as stored in FFP (spacing preserved). This is **not** invoked during Falcon sync.

**Validate VIN list (demo)** uses only local format checks and `POST /api/vins/validate` (master data) — no Falcon call.

## FFP orchestration

`POST /api/field-fixes/falcon/validate-vins` — API #2 only; returns `successVins` / `failedVins`.

`POST /api/field-fixes/falcon/sync` (authenticated):

1. Persists the field fix locally (`createBulkFieldFixes` — WSC segregation, VINs, procedures).
2. If Falcon API is enabled, calls **API #1 once per preview row** (`preview_rows` from WSC × procedure segregation). Each submission uses `fieldFixCode = {wsc_code}-{order_number}` (e.g. `SC11002-1`, `SC14003-1`). Re-sync uses stored per-row codes in `falcon_submission_results`.
3. Records `falcon_synced` / `falcon_resynced` / `falcon_vin_validated` rows in `field_fix_approval_history`.
4. Stores sync state on `field_fixes`:
   - `falcon_sync_status` — `pending` \| `syncing` \| `success` \| `partial` \| `failed` \| `skipped`
   - `falcon_external_id` — Falcon `fieldFixId` (first successful row)
   - `falcon_field_fix_code` — comma-joined successful `fieldFixCode` values
   - `falcon_submission_results` — JSON array per preview row (`field_fix_code`, `wsc_code`, `order_number`, `external_id`, `status`)
   - `falcon_sync_error_message`
   - `falcon_vin_association_result` — JSON from API #2

## Configuration

```env
FALCON_API_ENABLED=true
FALCON_API_BASE_URL=https://test2-falcon.mitsubishi-fuso.com
FALCON_API_USERNAME=
FALCON_API_PASSWORD=
```

When `FALCON_API_ENABLED` is false or credentials are missing, sync is **skipped** (`falcon_sync_status = skipped`) and the field fix is still saved locally.

## Mapping

Payload construction lives in `backend/services/falcon/FalconSubmissionMapper.js` (`buildFieldFixSubmissionRequest` → `finalizeFalconSubmissionBody`).

| Falcon field | FFP create form / DB | Mapper behaviour |
|--------------|----------------------|------------------|
| `fieldFixCode` | WSC (`wscCode` / `wscCodes`) | First WSC; after sync uses `falcon_field_fix_code`. UAT sample uses `A0001958`; FFP accepts any string. |
| `fieldFixClass` | `cftTeam` / `campaignType` | Default `Jisyu-taiou - J` when unmapped |
| `startDate` / `endDate` | `qmReleaseDate` / `targetEndDate` | ISO date |
| `uploadedBy` | — | `FALCON_API_USERNAME` or acting user |
| `fieldFixDescription` | `name`, `ff_qm_code_number` | `{field fix title} {QM work order number}` |
| `status` | workflow `status` | `Active` (or `Draft` for local draft) |
| `accountingOrder` | `mftbcAccountingOrder` | As stored (`M7-26-**-AB` allowed) |
| `industrialEngineFieldFix` | — | `false` |
| `cftDiscussionNumber` | `cftNumber` | CFT number |
| `fotaCampaign` / `fotaCampaignId` | — | `false` / `""` |
| `comments` | `remarks`, `description` | Remarks or portal default |
| `chassisSelection` | VIN upload (step 2) | **API #2 only** (not on sync API #1) |
| `oemInstalledParts[]` | `kitParts`, procedures, `field_fix_parts` | Kit children + procedure part numbers + DB parts |
| `oemInstalledParts[].unitPriceLimit` | `partsCost` (aggregate) | Spread `planned_oem_parts_cost` ÷ line count; else `FALCON_DEFAULT_UNIT_PRICE_LIMIT` (250) |
| `oemInstalledParts[].shippedByOem` | — | `false` |
| `oemInstalledParts[].partType` | — | `INSTALLED` |
| `nonOemParts[]` | `nonOemPartsCost` | One line; `unitPriceLimit` = planned non-OEM total |
| `standardLabor[]` | `laborHours`, `laborCost`, procedures | Falcon labor code `##-###-##-##` or fallback `01-001-01-10` when cost/hours &gt; 0 |
| `services[]` | `jimuhiCost`, `serviceCost` | Always includes JIMUHI line from `planned_jimuhi_cost` (default **1** JPY when unset); optional second line from `planned_services_cost` when &gt; 0 |
| `documents[]` | QM additional / stored docs | Base64 from blob when present; may be `[]` |

### Gap matrix (sample API vs QM form)

Fields in the Falcon UAT sample that have **no dedicated QM form control** are filled by defaults above. Per-part OEM unit prices, Falcon labor codes, `shippedByOem`, FOTA flags, and Falcon-specific document metadata are not captured on create; sync derives them from planned cost buckets and kit/procedure data so validation does not fail.

**D2S** does not supply Falcon submission fields (BOM/material master only).

### Environment

```env
FALCON_DEFAULT_UNIT_PRICE_LIMIT=250
# UAT: map FFP kit/test part numbers to a part that exists in Falcon catalog (default on test/UAT hosts)
FALCON_USE_CATALOG_FALLBACK_PARTS=true
FALCON_CATALOG_FALLBACK_PART_NUMBER=QC000002
FALCON_CATALOG_PART_NUMBERS=QC000002
```

- `FALCON_DEFAULT_UNIT_PRICE_LIMIT` — used when `partsCost` is zero or missing and an OEM line still needs a positive `unitPriceLimit`.
- `FALCON_USE_CATALOG_FALLBACK_PARTS` — when `true` (default if `FALCON_API_BASE_URL` contains `test` or `uat`), OEM lines whose part numbers are not in `FALCON_CATALOG_PART_NUMBERS` are consolidated to `FALCON_CATALOG_FALLBACK_PART_NUMBER` for API #1. FFP kit numbers like `LDT008A01EX` are valid in Code Gen/D2S but may not exist in Falcon UAT catalog.
- Set `FALCON_USE_CATALOG_FALLBACK_PARTS=false` in production once real Falcon catalog part numbers are wired from master data.

## Falcon sync preview (FFP)

`POST /api/field-fixes/falcon/preview` returns `preview_rows` with one row per WSC × procedure combination that has VINs.

| Preview field | Meaning |
|---------------|---------|
| `field_fix_code` | FFP preview label: `{wsc_code}-{order_number}` (e.g. `RC11017-1`, `RC13019-2`). Uses Falcon terminology; distinct from UAT sample `A0001958`. |
| `wsc_code` | Resolved WSC for VINs in that row (bucket-aware when multiple WSC markets share a region). |
| `order_number` | Work procedure index (1-based). |

Live sync (`POST /api/field-fixes/falcon/sync`) submits **one Falcon record per preview row** via API #1. `falcon_field_fix_code` stores comma-joined successful codes (e.g. `SC11002-1, SC14003-1`). Use a specific code when calling API #2 VIN validate.

## Falcon upsert semantics (confirm with UAT)

Task **10275** documents API #1 as a **create-style** submission (`fieldFixCode` in the sample is `A0001958`). FFP uses **stable composite codes** per preview row (`{wsc_code}-{order_number}`, e.g. `SC11002-1`) and re-POSTs the same code on re-sync.

| Falcon behavior | Re-sync with same `SC11002-1` | FFP handling |
|-----------------|--------------------------------|--------------|
| **Upsert** — same code updates the record | Succeeds (message may say created/updated) | Normal success via `isFalconSubmissionSuccess` |
| **Reject duplicate** — “already exists” | HTTP/body error on 2nd POST | If that code is already in `falcon_submission_results` with `status: success`, FFP treats the row as **success** (idempotent re-sync) |
| **Create-only** — never updates | 2nd POST always fails | Product must issue a **new** `fieldFixCode` (e.g. new suffix); old codes stay immutable |

**Action for Falcon/UAT owners:** confirm in one line whether `POST …/fieldFixSubmission` **updates** when `fieldFixCode` already exists. Until confirmed, assume upsert **or** duplicate-reject; FFP idempotent handling covers the reject case for codes we already synced.

If Falcon later exposes `fieldFixId` on update requests, add it to `buildFieldFixSubmissionRequest` in `FalconSubmissionMapper.js`.

## Re-sync playbook (portal → Falcon)

Re-sync is **not** a separate Falcon API. Use the same FFP routes as first sync:

- `POST /api/field-fixes/falcon/sync` — full create/edit payload + optional portal `id`
- `POST /api/field-fixes/:id/falcon/sync` — reload field fix from DB and sync preview rows (no full form body)

```mermaid
sequenceDiagram
  participant UI as CreateFieldFix
  participant FFP as POST_falcon_sync
  participant DB as field_fixes
  participant Falcon as API1_fieldFixSubmission

  UI->>FFP: sync payload + id when re-syncing
  FFP->>DB: createBulkFieldFixes updates same row when id matches
  FFP->>FFP: preview_rows SC11002-1 SC14003-1
  loop Each preview row
    FFP->>Falcon: POST same fieldFixCode + updated parts/labor/dates
    Falcon-->>FFP: success or already exists
  end
  FFP->>DB: falcon_submission_results + falcon_field_fix_code
```

### What to send on re-sync

| Goal | API | Notes |
|------|-----|--------|
| Update description, dates, accounting order, parts, labor, services | **API #1** (re-run sync) | Same `fieldFixCode` per preview row; `includeChassis: false` on API #1 |
| Add/update VIN chassis list in Falcon | **API #2** `POST /api/field-fixes/falcon/validate-vins` | Pass **`fieldFixCode`** for one WSC row (required when multiple codes exist) |
| Update portal draft before Falcon | Local save / sync body | Include portal **`id`** from first sync so `createBulkFieldFixes` updates the same `field_fixes` row |

### Re-sync checklist

1. **First sync** — Preview → confirm → `POST /falcon/sync` → `falcon_submission_results` + comma-joined `falcon_field_fix_code`.
2. **Edit portal data** — User changes description/costs/procedures/VINs; keep `formData.id` (portal UUID) on the create flow.
3. **Re-sync header** — “Re-sync to Falcon” runs the same endpoint; each preview row POSTs the same codes (`resolveSubmissionFieldFixCode` uses inline preview + stored `falcon_submission_results`).
4. **Update VINs** — For each Falcon code (`SC11002-1`, `SC14003-1`, …), run **Validate VIN list (Falcon)** with that explicit `fieldFixCode` (UI offers a picker when multiple codes are stored).

### Common pitfalls

- **Missing `id`** on re-sync — FFP may match by `wsc_code` string; if WSC list order changes, a **new** portal row and new Falcon codes may be attempted.
- **Comma-joined `falcon_field_fix_code`** — API #2 without `fieldFixCode` returns **400** when more than one code is stored; pass one code per validation call.
- **Duplicate procedure keys in `vinByProcedure`** — Can produce extra preview rows (same WSC, different order numbers); keep procedure mapping consistent across syncs.
