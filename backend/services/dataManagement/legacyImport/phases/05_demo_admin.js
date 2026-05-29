/*
 * Phase 5 — Ensure the single `demo_admin` user exists.
 *
 * Per the migration decision, we do NOT import the 295 legacy users
 * from UM_USERS / UM_ORG_USERS. Instead a single owner — `demo_admin`
 * — is the accountable user for every migrated field fix, document,
 * approval row and audit entry.
 *
 * This phase:
 *   - INSERTs (or fetches) the `demo_admin` user.
 *   - Assigns the `ADMIN` role if not already attached.
 *   - Stores the resulting `users.id` (INTEGER) in `ctx.demoAdminUserId`
 *     for every downstream phase to use as the FK target.
 *
 * Idempotency: a unique-on-email INSERT means a re-run picks up the
 * existing row and only adds the role link if missing.
 */

import pool from '../../../../config/database.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

const DEMO_ADMIN_EMAIL = 'demo_admin@fieldfixportal.local';
const DEMO_ADMIN_NAME = 'Demo Admin (FFP 1.0 migration)';

export default async function phase05_demo_admin(ctx) {
  const { state } = ctx;
  await state.setPhaseTotal(2);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Step 1 — insert-or-find demo_admin.
    let existing = await client.query(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [DEMO_ADMIN_EMAIL]
    );
    let userId;
    if (existing.rowCount > 0) {
      userId = existing.rows[0].id;
    } else {
      const hash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
      const ins = await client.query(
        `INSERT INTO users (name, email, password_hash, is_active, language)
         VALUES ($1, $2, $3, true, 'en')
         RETURNING id`,
        [DEMO_ADMIN_NAME, DEMO_ADMIN_EMAIL, hash]
      );
      userId = ins.rows[0].id;
    }
    await state.bumpPhaseProgress(1);

    // Step 2 — attach ADMIN role (or fall back to whichever role
    // exists; we tolerate environments where ADMIN was renamed).
    const roleRes = await client.query(
      `SELECT id, code FROM roles WHERE code = 'ADMIN' LIMIT 1`
    );
    if (roleRes.rowCount > 0) {
      const roleId = roleRes.rows[0].id;
      await client.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)
         ON CONFLICT (user_id, role_id) DO NOTHING`,
        [userId, roleId]
      );
    }
    await state.bumpPhaseProgress(1);

    await client.query('COMMIT');
    ctx.demoAdminUserId = userId;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }

  await state.setPhaseSummary({
    demo_admin_email: DEMO_ADMIN_EMAIL,
    demo_admin_user_id: ctx.demoAdminUserId,
  });
}
