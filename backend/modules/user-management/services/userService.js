import pool from '../config/database.js';
import { NotificationModel } from '../../../models/NotificationModel.js';
import User from '../models/User.js';
import Role from '../models/Role.js';
import UserRole from '../models/UserRole.js';
import UserCountry from '../models/UserCountry.js';
import UserRegion from '../models/UserRegion.js';
import { hashPassword } from '../utils/password.js';
import { invalidateUserCache } from '../middleware/auth.js';
import { emitToUsers } from '../../../realtime/notificationSocket.js';
import {
  buildLocalizedBellRows,
  sendBellEmailsForPrefs,
  sendEnglishEmailOnly,
} from '../../../services/bellNotificationEmail.js';
import { parseExternalEmailList, findUsersByNormalizedEmails } from '../../../utils/manualEmailRecipients.js';
import { htmlToPlainText } from '../../../services/MailService.js';
import { sendUserAddition } from '../../../services/FieldFixEmailService.js';

const BROADCAST_USER_LIMIT = 5000;

const RC_ROLE_CODES = new Set(['RC', 'RC_USER']);
const GD_ROLE_CODES = new Set(['GD', 'GD_USER']);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BROADCAST_SCHEMA_MISMATCH_MSG =
  'Database schema mismatch: users.id and notifications.user_id must use the same kind of key (both integer or both uuid). ' +
  'Align them with a migration—for example alter notifications.user_id to integer referencing users(id) if users use serial ids—and restart the server to refresh type introspection.';

/**
 * @param {string} s
 * @returns {string|null} lowercase hyphenated uuid
 */
function canonicalizeUserUuid(s) {
  const t = String(s).trim();
  if (UUID_RE.test(t)) {
    return t.toLowerCase();
  }
  const compact = t.replace(/-/g, '');
  if (/^[0-9a-f]{32}$/i.test(compact)) {
    return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`.toLowerCase();
  }
  return null;
}

/**
 * @param {unknown[]} userIds
 * @param {'int'|'uuid'} usersIdType
 * @param {'int'|'uuid'} notificationUserIdType
 * @returns {{ values: number[]|string[]; idType: 'int'|'uuid' }}
 */
function normalizeBroadcastUserIds(userIds, usersIdType, notificationUserIdType) {
  const raw = [
    ...new Set(
      userIds
        .map((x) => (x == null ? '' : String(x).trim()))
        .filter(Boolean)
    ),
  ];
  if (raw.length === 0) {
    throw new Error('No valid user IDs');
  }

  if (usersIdType !== notificationUserIdType) {
    throw new Error(BROADCAST_SCHEMA_MISMATCH_MSG);
  }

  if (usersIdType === 'uuid' && notificationUserIdType === 'uuid') {
    const out = [];
    for (const s of raw) {
      const c = canonicalizeUserUuid(s);
      if (!c) {
        throw new Error(
          'Each user id must be a UUID (standard hyphenated form or 32 hex digits) when users.id is uuid'
        );
      }
      out.push(c);
    }
    return { values: [...new Set(out)], idType: 'uuid' };
  }

  const ints = raw.map((s) => {
    if (!/^\d+$/.test(s)) {
      throw new Error(
        'User IDs must be integer strings when users.id and notifications.user_id are integers'
      );
    }
    return parseInt(s, 10);
  });
  return { values: [...new Set(ints)], idType: 'int' };
}

function toNullableTrimmedString(value) {
  if (value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed || null;
}

function resolveProfileNameUpdate(user, body) {
  if (body.display_name !== undefined && String(body.display_name).trim()) {
    return String(body.display_name).trim();
  }
  if (body.first_name === undefined && body.last_name === undefined) {
    return undefined;
  }
  const parts = (user.name || '').split(/\s+/).filter(Boolean);
  const first = body.first_name !== undefined ? String(body.first_name).trim() : parts[0] || '';
  const last = body.last_name !== undefined ? String(body.last_name).trim() : parts.slice(1).join(' ');
  return [first, last].filter(Boolean).join(' ').trim() || user.name;
}

function buildActiveProfileUpdatePayload(user, body) {
  const updatePayload = {};

  const name = resolveProfileNameUpdate(user, body);
  if (name !== undefined) {
    updatePayload.name = name;
  }
  if (body.phone_number !== undefined) {
    updatePayload.mobile = body.phone_number === null ? null : String(body.phone_number).trim();
  }
  if (body.language !== undefined) {
    updatePayload.language = body.language;
  }
  if (body.sso_id !== undefined) {
    updatePayload.ssoId = toNullableTrimmedString(body.sso_id);
  }
  if (body.address !== undefined) {
    updatePayload.address = toNullableTrimmedString(body.address);
  }

  return updatePayload;
}

function normalizeCreateUserName(otherData) {
  if (otherData.name !== undefined) {
    otherData.name = otherData.name.trim().replace(/\s+/g, ' ');
  }
}

function resolveRolesToAssign(roleIds, roleId) {
  if (roleIds && Array.isArray(roleIds) && roleIds.length > 0) {
    return roleIds;
  }
  if (roleId) {
    return [roleId];
  }
  return [];
}

async function loadRolesForAssignment(rolesToAssign) {
  const roles = [];
  for (const rid of rolesToAssign) {
    const role = await Role.findById(rid);
    if (!role) {
      throw new Error(`Role with id ${rid} not found`);
    }
    roles.push(role);
  }
  return roles;
}

function getRegionalRoleFlags(roles) {
  return {
    hasRC: roles.some((r) => RC_ROLE_CODES.has(r.code)),
    hasGD: roles.some((r) => GD_ROLE_CODES.has(r.code)),
  };
}

function validateCreateUserRegionalData(hasRC, hasGD, region, country) {
  if ((hasRC || hasGD) && (!region || !Array.isArray(region) || region.length === 0)) {
    throw new Error('At least one region is required for RC and GD users');
  }
  if (hasGD || (hasRC && hasGD)) {
    if (!country || !Array.isArray(country) || country.length === 0) {
      throw new Error('At least one country is required for GD users');
    }
  }
}

async function insertUserRoles(client, newUserId, rolesToAssign) {
  for (const rid of rolesToAssign) {
    await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [newUserId, rid]);
  }
}

async function insertUserRegions(client, newUserId, region) {
  for (const r of region) {
    await client.query('INSERT INTO user_regions (user_id, region) VALUES ($1, $2)', [newUserId, r]);
  }
}

async function insertUserCountries(client, newUserId, country) {
  for (const c of country) {
    await client.query('INSERT INTO user_countries (user_id, country) VALUES ($1, $2)', [newUserId, c]);
  }
}

async function persistNewUser(client, {
  otherData,
  email,
  passwordHash,
  rolesToAssign,
  hasRC,
  hasGD,
  region,
  country,
}) {
  const insertResult = await client.query(
    `INSERT INTO users (name, email, password_hash, language, sso_id, mobile, address, region, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      otherData.name || null,
      email,
      passwordHash,
      otherData.language || 'en',
      otherData.ssoId || null,
      otherData.mobile || null,
      otherData.address || null,
      otherData.region || null,
      otherData.isActive !== undefined ? otherData.isActive : true,
    ]
  );
  const newUserId = insertResult.rows[0].id;

  await insertUserRoles(client, newUserId, rolesToAssign);

  if ((hasRC || hasGD) && region && Array.isArray(region)) {
    await insertUserRegions(client, newUserId, region);
  }

  if ((hasGD || (hasRC && hasGD)) && country && Array.isArray(country)) {
    await insertUserCountries(client, newUserId, country);
  }

  return newUserId;
}

const UPDATE_USER_ALLOWED_FIELDS = [
  'name', 'email', 'passwordHash', 'language', 'ssoId', 'mobile', 'address', 'region', 'isActive',
];

const UPDATE_USER_FIELD_TO_DB = {
  name: 'name',
  email: 'email',
  passwordHash: 'password_hash',
  language: 'language',
  ssoId: 'sso_id',
  mobile: 'mobile',
  address: 'address',
  region: 'region',
  isActive: 'is_active',
};

function buildUserUpdateClauses(userData, allowedFields) {
  const updates = [];
  const values = [];
  let paramCount = 1;

  for (const field of allowedFields) {
    if (userData[field] === undefined) {
      continue;
    }
    updates.push(`${UPDATE_USER_FIELD_TO_DB[field]} = $${paramCount}`);
    values.push(userData[field]);
    paramCount++;
  }

  return { updates, values, paramCount };
}

function assertSelfUpdateAllowed(isSelfUpdate, otherUserData) {
  if (!isSelfUpdate) {
    return;
  }
  if (otherUserData.roleIds !== undefined || otherUserData.roleId !== undefined) {
    throw new Error('You cannot change your own roles. Please contact an administrator.');
  }
  if (otherUserData.isActive !== undefined) {
    throw new Error('You cannot change your own active status. Please contact an administrator.');
  }
}

async function applyPasswordHashToUserData(otherUserData) {
  if (!otherUserData.password) {
    return;
  }
  otherUserData.passwordHash = await hashPassword(otherUserData.password);
  delete otherUserData.password;
}

async function applyUserFieldUpdates(client, id, otherUserData) {
  const { updates, values, paramCount } = buildUserUpdateClauses(otherUserData, UPDATE_USER_ALLOWED_FIELDS);
  if (updates.length === 0) {
    return;
  }

  values.push(id);
  await client.query(
    `UPDATE users SET ${updates.join(', ')}, updated_at = NOW() WHERE id = $${paramCount}`,
    values
  );
}

async function replaceUserRoles(client, userId, roleIds) {
  await client.query('DELETE FROM user_roles WHERE user_id = $1', [userId]);
  await insertUserRoles(client, userId, roleIds);
}

async function replaceUserRegions(client, userId, region) {
  await client.query('DELETE FROM user_regions WHERE user_id = $1', [userId]);
  if (Array.isArray(region) && region.length > 0) {
    await insertUserRegions(client, userId, region);
  }
}

async function replaceUserCountries(client, userId, country) {
  await client.query('DELETE FROM user_countries WHERE user_id = $1', [userId]);
  if (Array.isArray(country) && country.length > 0) {
    await insertUserCountries(client, userId, country);
  }
}

async function persistUserUpdate(client, id, { otherUserData, roleIds, region, country, isSelfUpdate }) {
  await applyUserFieldUpdates(client, id, otherUserData);

  if (roleIds !== undefined && !isSelfUpdate) {
    await replaceUserRoles(client, id, roleIds);
  }
  if (region !== undefined) {
    await replaceUserRegions(client, id, region);
  }
  if (country !== undefined) {
    await replaceUserCountries(client, id, country);
  }
}

const BROADCAST_NOTIFICATION_TYPES = ['info', 'success', 'warning', 'error', 'system'];

function assertBroadcastRecipients(hasUsers, extList) {
  if (!hasUsers && extList.length === 0) {
    throw new Error('userIds or additionalEmails is required');
  }
}

function resolveBroadcastUserIds(hasUsers, userIds, usersIdType, notificationUserIdType) {
  if (!hasUsers) {
    return { values: [], idType: usersIdType };
  }
  const norm = normalizeBroadcastUserIds(userIds, usersIdType, notificationUserIdType);
  if (norm.values.length > BROADCAST_USER_LIMIT) {
    throw new Error(`At most ${BROADCAST_USER_LIMIT} recipients per request`);
  }
  return norm;
}

function validateBroadcastContent(title, message) {
  const t = String(title || '').trim();
  const m = String(message || '').trim();
  if (!t) {
    throw new Error('title is required');
  }
  if (!m) {
    throw new Error('message is required');
  }
  if (t.length > 255) {
    throw new Error('title must be at most 255 characters');
  }
  if (m.length > 10000) {
    throw new Error('message must be at most 10000 characters');
  }
  return { t, m };
}

function resolveNotificationType(type) {
  return BROADCAST_NOTIFICATION_TYPES.includes(type) ? type : 'info';
}

function collectExtraRecipientIds(extList, emailMap, values) {
  const merged = new Set(values.map((x) => String(x)));
  const extraIds = [];
  for (const em of extList) {
    const hit = emailMap.get(em);
    if (hit && !merged.has(String(hit.id))) {
      merged.add(String(hit.id));
      extraIds.push(hit.id);
    }
  }
  return extraIds;
}

function assertBroadcastRecipientLimit(allIds) {
  if (allIds.length > BROADCAST_USER_LIMIT) {
    throw new Error(`At most ${BROADCAST_USER_LIMIT} recipients per request`);
  }
}

function usersByIdVerifySql(idType) {
  return idType === 'uuid'
    ? 'SELECT id FROM users WHERE id = ANY($1::uuid[])'
    : 'SELECT id FROM users WHERE id = ANY($1::int[])';
}

async function verifyUserIdsExist(ids, idType, errorMessage) {
  if (ids.length === 0) {
    return;
  }
  const res = await pool.query(usersByIdVerifySql(idType), [ids]);
  if (res.rows.length !== ids.length) {
    throw new Error(errorMessage);
  }
}

function fireAndForget(promise, context) {
  promise.catch((error) => {
    console.error(context, error?.message || error);
  });
}

function emitBroadcastNotifications(rows) {
  const emitIds = rows.map((r) => r.user_id).filter((x) => x != null);
  if (emitIds.length) {
    emitToUsers(emitIds, 'in_app_notification:new', {
      source: 'manage_users_broadcast',
    });
  }
}

function sendExternalBroadcastEmails(extList, emailMap, title, message) {
  const plainText = htmlToPlainText(message);
  for (const em of extList) {
    if (!emailMap.has(em)) {
      fireAndForget(
        sendEnglishEmailOnly(em, title, plainText, message),
        '[userService] broadcast external email:'
      );
    }
  }
}

function dispatchBroadcastBellEmails(prefs, rows) {
  fireAndForget(
    sendBellEmailsForPrefs(prefs, rows, { isMessageHtml: true }),
    '[userService] broadcast bell email:'
  );
}

class UserService {
  async getAll(filters = {}) {
    return await User.findAll(filters);
  }

  async getById(id) {
    const user = await User.findById(id);
    if (!user) {
      throw new Error('User not found');
    }
    return user;
  }

  /**
   * Self-service profile patch for /users/active (name parts, mobile, language only).
   */
  async patchActiveProfile(userId, body) {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const updatePayload = buildActiveProfileUpdatePayload(user, body);
    if (Object.keys(updatePayload).length === 0) {
      return user;
    }

    return await this.update(String(userId), updatePayload, userId);
  }

  async create(userData) {
    const { email, password, roleIds, roleId, country, region, ...otherData } = userData;

    normalizeCreateUserName(otherData);

    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    const rolesToAssign = resolveRolesToAssign(roleIds, roleId);
    if (rolesToAssign.length === 0) {
      throw new Error('At least one role is required. Provide either roleIds array or roleId.');
    }

    const roles = await loadRolesForAssignment(rolesToAssign);
    const { hasRC, hasGD } = getRegionalRoleFlags(roles);
    validateCreateUserRegionalData(hasRC, hasGD, region, country);

    const passwordHash = await hashPassword(password);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const newUserId = await persistNewUser(client, {
        otherData,
        email,
        passwordHash,
        rolesToAssign,
        hasRC,
        hasGD,
        region,
        country,
      });
      await client.query('COMMIT');
      const created = await User.findById(newUserId);
      if (created?.email) {
        sendUserAddition(created, userData.added_by_name ? { name: userData.added_by_name } : null);
      }
      return created;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async update(id, userData, requestingUserId = null) {
    const user = await User.findById(id);
    if (!user) {
      throw new Error('User not found');
    }

    const { country, region, roleIds, ...otherUserData } = userData;
    normalizeCreateUserName(otherUserData);

    const isSelfUpdate = requestingUserId && parseInt(id) === parseInt(requestingUserId);
    assertSelfUpdateAllowed(isSelfUpdate, otherUserData);
    await applyPasswordHashToUserData(otherUserData);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await persistUserUpdate(client, id, { otherUserData, roleIds, region, country, isSelfUpdate });
      await client.query('COMMIT');
      invalidateUserCache(parseInt(id));
      return await User.findById(id);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async activate(id) {
    const result = await User.activate(id);
    invalidateUserCache(parseInt(id));
    return result;
  }

  async deactivate(id) {
    const result = await User.deactivate(id);
    invalidateUserCache(parseInt(id));
    return result;
  }

  async delete(id) {
    invalidateUserCache(parseInt(id));
    return await User.delete(id);
  }

  async getUserRoles(id) {
    return await UserRole.findByUser(id);
  }

  async assignRole(userId, roleId) {
    await UserRole.add(userId, roleId);
    invalidateUserCache(parseInt(userId));
    return await UserRole.findByUser(userId);
  }

  async removeRole(userId, roleId) {
    await UserRole.remove(userId, roleId);
    invalidateUserCache(parseInt(userId));
    return await UserRole.findByUser(userId);
  }

  async broadcastInAppNotification({ userIds, title, message, type = 'info', additionalEmails = [] }) {
    const hasUsers = Array.isArray(userIds) && userIds.length > 0;
    const extList = parseExternalEmailList(additionalEmails, 200);
    assertBroadcastRecipients(hasUsers, extList);

    const [notificationUserIdType, usersIdType] = await Promise.all([
      NotificationModel.getNotificationsUserIdType(),
      NotificationModel.getUsersTableIdType(),
    ]);

    const { values, idType } = resolveBroadcastUserIds(hasUsers, userIds, usersIdType, notificationUserIdType);
    const { t, m } = validateBroadcastContent(title, message);
    const notificationType = resolveNotificationType(type);

    const emailMap = extList.length > 0 ? await findUsersByNormalizedEmails(extList) : new Map();
    const extraIds = collectExtraRecipientIds(extList, emailMap, values);
    const allIds = [...values, ...extraIds];

    assertBroadcastRecipientLimit(allIds);
    await verifyUserIdsExist(values, idType, 'One or more user IDs are invalid');
    await verifyUserIdsExist(extraIds, idType, 'One or more additional email recipients are invalid');

    const { rows, prefs } = await buildLocalizedBellRows({
      userIds: allIds,
      idType,
      baseTitle: t,
      baseMessage: m,
      isMessageHtml: true,
    });

    const count = await NotificationModel.bulkCreateWithPerUserContent(
      rows,
      {
        type: notificationType,
        field_fix_id: null,
        link: null,
        priority: null,
        metadata: { source: 'manage_users_broadcast' },
      },
      idType
    );

    emitBroadcastNotifications(rows);
    sendExternalBroadcastEmails(extList, emailMap, t, m);
    dispatchBroadcastBellEmails(prefs, rows);

    return { sent: count };
  }
}

export default new UserService();
