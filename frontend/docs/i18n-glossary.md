# i18n glossary (product terms)

Use these consistently across `de` / `es` / `it` / `fr` unless local regulations require otherwise. Brand and system names often stay in English.

**`fieldFix.*` in non-English files:** values often still match English (merged from `scripts/fieldfix-en-scaffold.json`) so keys stay aligned; replace copy in `de` / `es` / `it` / `fr` / `ja` when reviewed. **`dashboard.*` and `pages.*`** use localized strings. **`userManagement.*`** is translated per locale (including Japanese). The **`ja`** bundle is a full JSON mirror of **`en`** (same keys); regenerate with `npm run i18n:merge-user-management` after changing the English tree if you extend `userManagement` programmatically.

| Term (EN) | Notes |
|-----------|--------|
| Field Fix | Product name; often kept as “Field Fix” in translations. |
| FUSO | Brand; do not translate. |
| CFT | Campaign / technical identifier; keep “CFT”. |
| WSC | Workshop code; keep “WSC”. |
| VIN | Vehicle identification number; keep “VIN”. |
| QM | Quality Management role/context; often kept as “QM”. |
| RC / GD / CS | Role or org abbreviations; keep short forms; expand in UI only if product asks. |
| Falcon / DZS | External system names; do not translate. |
| FOC | Free of charge (parts); often kept as “FOC”. |
| MFTBC | Company/org abbreviation; do not translate. |

## Key namespaces

- **`notifications.*`**: Notification center, lists, modals, CSV export column headers.
- **`fieldFix.*`**: Field fix creation wizard (`CreateFieldFix`), kit/VIN dialogs, parts table labels, validation and toasts.
- **`dashboard.*`**: QM dashboard shell (welcome, filters, metrics titles, tabs).
- **`pages.*`**: Legacy tabbed pages (Field Fix Progress, Master Model, Mapping) — titles and tab labels.
- **`userManagement.*`**: User create/edit form labels and actions (used via `useLanguage` → `userManagement.<key>`).

Run `npm run check:i18n` after editing any `translation.json` to ensure **en, de, es, it, fr, ja** share the same keys. After changing Field Fix keys in `scaffold-fieldfix-en.mjs`, run `npm run i18n:scaffold-fieldfix` and `npm run i18n:merge-fieldfix`. After editing user-management merge data, run `npm run i18n:merge-user-management`.
