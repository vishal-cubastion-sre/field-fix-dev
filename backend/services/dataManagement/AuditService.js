/*
 * AuditService — append-only log of every mutation the Data
 * Management Console performs. The console enforces that the
 * `data_change_audit` row is written inside the same transaction as
 * the data change, so partial audit trails are impossible.
 */

import { getClient } from '../../config/database.js';

async function record({
  client,
  userId,
  action,
  targetTable,
  targetPk,
  before,
  after,
  metadata,
}) {
  const exec = client || (await getClient());
  const ownsClient = !client;
  try {
    await exec.query(
      `INSERT INTO data_change_audit
         (user_id, action, target_table, target_pk, before_data, after_data, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, NOW())`,
      [
        userId ?? null,
        action,
        targetTable,
        targetPk != null ? String(targetPk) : null,
        before ? JSON.stringify(before) : null,
        after ? JSON.stringify(after) : null,
        metadata ? JSON.stringify(metadata) : null,
      ]
    );
  } finally {
    if (ownsClient && exec.release) exec.release();
  }
}

async function listForTable(targetTable, { limit = 100 } = {}) {
  const exec = await getClient();
  try {
    const r = await exec.query(
      `SELECT id, user_id, action, target_table, target_pk,
              before_data, after_data, metadata, created_at
       FROM data_change_audit
       WHERE target_table = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [targetTable, Math.min(Math.max(1, limit), 500)]
    );
    return r.rows;
  } finally {
    exec.release();
  }
}

export const AuditService = {
  record,
  listForTable,
};

export default AuditService;
