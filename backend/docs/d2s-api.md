# D2S outbound API (FFP → SAP CPI)

Code generation uploads master CFT BOM and material master data to D2S via SAP Integration Suite (CPI).

## Separation from dashboard D2S data

| Concern | Mechanism | Tables / routes |
|--------|-----------|-----------------|
| **Upload BOM / material master** | JSON POST (`FFP_REQUEST`) | `POST /api/master-cft/:cftNumber/sync-to-d2s` |
| **Preview before upload** | Internal preview builder | `POST /api/master-cft/:cftNumber/d2s-preview` |
| **Retry failed upload** | Same outbound API | `POST /api/master-cft/:cftNumber/retry-d2s` |
| **Dashboard parts allocation** | Azure Blob weekly KPI + optional manual CSV | `d2s_parts_allocations` — see [d2s-dashboard-ingest.md](./d2s-dashboard-ingest.md) |

## Endpoint

- **POST** `{D2S_API_URL}` (e.g. CPI HTTP adapter `.../http/FFP_To_D2S_Test`)
- **Content-Type:** `application/json`
- **Auth:** OAuth2 `client_credentials` (Bearer token on the upload request)

## Request contract

Root object uses exact key casing:

```json
{
  "FFP_REQUEST": {
    "requestMeta": {
      "requestId": "ffp-20260324-0001",
      "timestamp": "2026-03-24T10:15:00Z",
      "sourceSystem": "FFP_2.0",
      "requestedBy": "QM_USER"
    },
    "cftNumber": "8000",
    "syncAction": "UPLOAD_TO_D2S",
    "Status": "",
    "Message": "",
    "bomData": [],
    "materialMasterData": []
  }
}
```

Mapping is implemented in `backend/services/d2s/D2sSubmissionMapper.js` from the preview shape built in `MasterCftService.getD2sPreviewData`.

## Configuration

```env
D2S_API_ENABLED=true
D2S_API_URL=https://fuso-integrationsuite-dev-nzag5opx.it-cpi006-rt.cfapps.jp10.hana.ondemand.com/http/FFP_To_D2S_Test
D2S_CLIENT_ID=
D2S_CLIENT_SECRET=
D2S_OAUTH_TOKEN_URL=https://fuso-integrationsuite-dev-nzag5opx.authentication.jp10.hana.ondemand.com/oauth/token
D2S_REQUESTED_BY=QM_USER
```

If `D2S_OAUTH_TOKEN_URL` is omitted, the backend derives it from `D2S_API_URL` using the SAP BTP pattern  
`https://{subaccount}.authentication.jp10.hana.ondemand.com/oauth/token`.

When `D2S_API_ENABLED` is false or credentials are missing, create/retry marks sync as **skipped**; explicit sync returns HTTP 503.

### TLS / corporate proxy

If the UI returns `D2S TLS certificate validation failed` but `curl` to the OAuth URL works, Node does not trust the same CA chain (common with corporate SSL inspection). Options:

- **Local dev:** `D2S_TLS_INSECURE=true` in `backend/.env` (do not use in production).
- **Preferred:** `D2S_CA_CERT_PATH=/path/to/corporate-root.pem` or `NODE_EXTRA_CA_CERTS`.

## Smoke test

```bash
cd backend
D2S_API_ENABLED=true \
D2S_API_URL=... \
D2S_CLIENT_ID=... \
D2S_CLIENT_SECRET=... \
npm run smoke:d2s -- 8000
```

Optional second argument: CFT number to preview-map only (dry run with `D2S_SMOKE_DRY_RUN=1`).
