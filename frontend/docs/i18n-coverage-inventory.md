# i18n coverage inventory

This document lists **static UI copy** locations and how they map to locale files under `frontend/src/locales/{en,de,es,it,fr}/translation.json`.

## Canonical files

| Locale | Path |
|--------|------|
| English (source of truth for keys) | `frontend/src/locales/en/translation.json` |
| German | `frontend/src/locales/de/translation.json` |
| Spanish | `frontend/src/locales/es/translation.json` |
| Italian | `frontend/src/locales/it/translation.json` |
| French | `frontend/src/locales/fr/translation.json` |
| Japanese (same key tree as English; used for UI + user-management forms) | `frontend/src/locales/ja/translation.json` |

Run `pnpm run check:i18n` or `npm run check:i18n` to verify all five files share the **same nested key structure**. After editing `fieldfix-en-scaffold.json` / `scaffold-fieldfix-en.mjs`, run `npm run i18n:scaffold-fieldfix` then `npm run i18n:merge-fieldfix` so every locale stays in sync.

## JSON namespaces (high level)

| Namespace | Purpose |
|-----------|---------|
| `header`, `sidebar`, `nav`, `auth`, `lang` | Shell, navigation, login |
| `notifications.*` | Notifications module (already migrated) |
| `fieldFix.*` | Field fix creation wizard, parts table, related toasts/validation |
| `dashboard.*` | Shared dashboard strings (loading, QM dashboard filters/buttons) |
| `pages.*` | Tabbed legacy shells: Field Fix Progress, Master Model, Mapping (titles + tab labels) |
| `userManagement.*` | User-management module strings (formerly `utils/translations.ts` en/ja); all UI languages + ja |

## Module → primary files

### Covered via `notifications.*` (existing)

- `frontend/src/modules/notifications/**` (pages, modals, tables, rich editor)
- `frontend/src/app/components/Header.tsx`, `Sidebar.tsx`, `NotificationCenter.tsx`
- Field-fix **notification** views: `FieldFixNotificationsPage.tsx`, `FieldFixNotificationDetail.tsx`

### Covered via `fieldFix.*`

- `frontend/src/app/components/CreateFieldFix.tsx` — wizard UI, validation messages (via `i18n.t`), toasts, dialogs (primary flows)
- `frontend/src/app/components/field-fix/PartsTable.tsx` — parts listing labels

### Covered via `dashboard.*`

- `frontend/src/app/components/Dashboard.tsx` — loading state
- `frontend/src/app/components/dashboard/QMDashboard.tsx` — welcome, filters, create button, metric cards, tabs

### Covered via `pages.*`

- `frontend/src/pages/FieldFixProgress/FieldFixProgress.jsx` — page title and tab labels
- `frontend/src/pages/MasterModel/MasterModel.jsx` — page title and tab labels
- `frontend/src/pages/Mapping/Mapping.jsx` — page title and tab labels

### Still English-only (future passes)

Large legacy surfaces not yet wired to `t()`:

- `frontend/src/app/components/CreateFieldFix.tsx` — remaining literals inside child flows, API error passthrough, etc.
- `frontend/src/app/components/field-fix/*` except `PartsTable` (e.g. `WorkProceduresTable`, `FormField`, `CsPipelineApprovalPanel`, …)
- `frontend/src/app/components/rc/**`, `gd/**`, `cshq/**`, `EnhancedDashboard.tsx`, `ProfilePage.tsx`, `UserManagement.tsx`
- `frontend/src/pages/**` (`.jsx` Master Model, Mapping, Field Fix Progress, …)
- `frontend/src/modules/user-management/**` — shared `userManagement.*` keys in `translation.json` (see `useLanguage` hook); many screens still have other hardcoded copy
- `frontend/src/modules/code-generation/**`

## Notes for the business team

1. **Keys are stable identifiers** — UI text can change in JSON without code changes.
2. **Non-English values** are best-effort drafts; refine in place in `de` / `es` / `it` / `fr` files.
3. **Product names** (FUSO, Field Fix, CFT, WSC, VIN, etc.) appear in the glossary doc: `frontend/docs/i18n-glossary.md`.
