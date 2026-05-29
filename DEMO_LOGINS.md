# Demo logins (Field Fix Portal)

After running the user-management seeder, use these credentials to log in. Each user has one role; the app derives dashboard/list access from that role.

## How to run the seeder

From the project root:

```bash
node backend/run-seeder.js
```

This will:

1. Run migrations (if any pending)
2. Seed roles (ADMIN, CREATOR_QM, APPROVER_L4, CSHQ, RC, GD, SC_FDP, READ_ONLY)
3. Seed modules (DASHBOARD, FIELD_FIX, USER_MANAGEMENT, etc.)
4. Seed API registry and role permissions **once per database** (tracked in `app_seed_flags`; later `npm run seed` runs skip this pair so manual screen/API access changes are not overwritten)
5. Create default admin user (if not exists)
6. Seed region centers, countries, country–RC mappings
7. Create dummy users (one per role)

To **re-apply** API registry + role permission seeding (e.g. after adding routes in code), run in SQL:

```sql
DELETE FROM app_seed_flags WHERE flag_key = 'screen_access_baseline_v1';
```

Then run the seeder again.

Ensure your `.env` has the same `PG_*` (and optional `JWT_SECRET`) used by the main backend so the user-management module uses the same database.

Set `SEED_USER_PASSWORD` in `backend/.env` before running the seeder. All seeded users (admin + demo roles) share that password. If unset, the seeder generates a one-time random password and prints it in the console.

---

## Credentials

After seeding, log in with the emails below and the password from `SEED_USER_PASSWORD` (or the password printed by the seeder).

| Role        | Email                 | Notes                          |
|------------|------------------------|--------------------------------|
| Admin      | admin@fieldfix.com     | Full access                    |
| QM Creator | creator@fieldfix.com   | Create field fixes, drafts, etc. |
| Approver L4| approver@fieldfix.com  | Approve field fixes            |
| CS-HQ      | cshq@fieldfix.com      | CS-HQ flow, region-wise docs   |
| RC         | rc@fieldfix.com        | RC flow; select RC Region in header |
| GD         | gd@fieldfix.com        | GD flow                        |
| Read-only  | readonly@fieldfix.com  | Read-only access               |
| SC/FDP     | scfdp@fieldfix.com     | Service Center / FDP           |

---

## Auth in API calls

- The frontend sends `Authorization: Bearer <token>` on every request to `/api/*` (except `/api/auth/login`).
- Token is stored in `localStorage` after login and cleared on logout or 401.
- Field-fix, parts, master, and other app APIs are protected with the same `authenticate` middleware; without a valid token they return 401 and the app redirects to `/login`.

## Role → app behavior

- **CREATOR_QM** → Creator (create field fix, drafts, approvals list)
- **APPROVER_L4** → QM L4 (approvals)
- **CSHQ** → CS-HQ list/detail and region-wise documents
- **RC** → RC list/detail; use “RC Region” in header to filter by region
- **GD** → GD flow
- **ADMIN** → Full access including User Management, Master Model, API Registry
