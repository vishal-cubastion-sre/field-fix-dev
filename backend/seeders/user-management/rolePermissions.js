import Role from '../../modules/user-management/models/Role.js';
import Module from '../../modules/user-management/models/Module.js';
import RolePermission from '../../modules/user-management/models/RolePermission.js';

/** Modules used for field fix flow */
const FIELD_FIX_MODULES = [
  'DASHBOARD',
  'FIELD_FIX',
  'CREATE_NEW_FIELD_FIX',
  'SAVED_FIELD_FIX',
  'PENDING_FOR_APPROVAL',
  'RETURNED_FIELD_FIX',
  'ARCHIVED_FIELD_FIX',
  'RELEASED_FIELD_FIX',
  'NEW_FIELD_FIX_FROM_CSHQ',
  'ON_HOLD_FIELD_FIX',
  'READY_TO_RELEASE',
  'RELEASED_FIELD_FIX_TO_GD',
  'FIELD_FIX_LIMITED_TO_RC',
  'NEW_FIELD_FIX_FROM_QM'
];

const MAPPING_MODULES = [
  'MAPPING',
  'COUNTRY_MAPPING',
  'GENERAL_DISTRIBUTORS'
];

const NOTIFICATION_MODULES = [
  'NOTIFICATIONS',
  'NOTIFICATION_CREATE',
  'NOTIFICATION_CS',
  'NOTIFICATION_RC',
  'NOTIFICATION_GD'
];

/** Default READ on Universal Search for operational / read-only roles only (not QM creator or approvers). */
const UNIVERSAL_SEARCH_DEFAULT_ROLE_CODES = [
  'CS_HQ_USER',
  'CS_APPROVER',
  'RC_USER',
  'GD_USER',
  'FIELD_FIX_VIEWER'
];

/** QM-side roles: Universal Search is not part of the baseline; grant via Manage Roles if needed. */
const UNIVERSAL_SEARCH_REVOKE_ROLE_CODES = [
  'CREATOR_QM',
  'PST_L4_APPROVER',
  'QM_L4_APPROVER',
  'QM_L3_APPROVER'
];

const FULL_ACCESS_ROLE_CODES = [
  'CREATOR_QM',
  'PST_L4_APPROVER',
  'QM_L4_APPROVER',
  'QM_L3_APPROVER',
  'CS_HQ_USER',
  'CS_APPROVER',
  'RC_USER',
  'GD_USER',
];

const DASHBOARD_ASSIGNMENTS = [
  { codes: ['CREATOR_QM', 'PST_L4_APPROVER', 'QM_L4_APPROVER', 'QM_L3_APPROVER'], keys: ['DASHBOARD_QM', 'DASHBOARD_HOME'] },
  { codes: ['CS_HQ_USER', 'CS_APPROVER'], keys: ['DASHBOARD_CS', 'DASHBOARD_HOME'] },
  { codes: ['RC_USER'], keys: ['DASHBOARD_RC', 'DASHBOARD_HOME'] },
  { codes: ['GD_USER'], keys: ['DASHBOARD_GD', 'DASHBOARD_HOME'] },
];

const NOTIFICATION_ROLE_MAP = {
  CREATOR_QM: ['NOTIFICATIONS', 'NOTIFICATION_CREATE'],
  PST_L4_APPROVER: ['NOTIFICATIONS', 'NOTIFICATION_CREATE'],
  QM_L4_APPROVER: ['NOTIFICATIONS', 'NOTIFICATION_CREATE'],
  QM_L3_APPROVER: ['NOTIFICATIONS', 'NOTIFICATION_CREATE'],
  CS_HQ_USER: ['NOTIFICATIONS', 'NOTIFICATION_CS'],
  CS_APPROVER: ['NOTIFICATIONS', 'NOTIFICATION_CS'],
  RC_USER: ['NOTIFICATIONS', 'NOTIFICATION_RC'],
  GD_USER: ['NOTIFICATIONS', 'NOTIFICATION_GD'],
};

const USER_MGMT_MODULES = ['USER_MANAGEMENT', 'MANAGE_USERS'];

async function seedPermissionIfNotExists(roleId, moduleKey, access) {
  const existing = await RolePermission.findByRoleAndModule(roleId, moduleKey);
  if (existing) return false;
  await RolePermission.create({ roleId, moduleKey, access });
  return true;
}

function buildModuleKeyMap(allModules) {
  return new Map(allModules.map((m) => [m.key, m]));
}

async function seedPermissionsForKeys(roleId, moduleKeys, access, moduleMap) {
  for (const key of moduleKeys) {
    if (moduleMap.has(key)) {
      await seedPermissionIfNotExists(roleId, key, access);
    }
  }
}

async function seedAdminFullAccess(adminRole, allModules) {
  if (!adminRole) {
    return;
  }
  for (const mod of allModules) {
    await seedPermissionIfNotExists(adminRole.id, mod.key, 'FULL');
  }
  console.log('  ✅ ADMIN: FULL on all modules');
}

async function seedFullAccessRoles(moduleMap) {
  for (const code of FULL_ACCESS_ROLE_CODES) {
    const role = await Role.findByCode(code);
    if (!role) {
      continue;
    }
    await seedPermissionsForKeys(role.id, FIELD_FIX_MODULES, 'FULL', moduleMap);
    console.log(`  ✅ ${code}: FULL on field fix modules`);
    await seedPermissionsForKeys(role.id, MAPPING_MODULES, 'READ', moduleMap);
    console.log(`  ✅ ${code}: READ on mapping modules`);
  }
}

async function seedFieldFixViewerPermissions(moduleMap) {
  const viewerRole = await Role.findByCode('FIELD_FIX_VIEWER');
  if (!viewerRole) {
    return;
  }
  await seedPermissionsForKeys(viewerRole.id, FIELD_FIX_MODULES, 'READ', moduleMap);
  console.log('  ✅ FIELD_FIX_VIEWER: READ on field fix modules');
  await seedPermissionsForKeys(viewerRole.id, MAPPING_MODULES, 'READ', moduleMap);
  console.log('  ✅ FIELD_FIX_VIEWER: READ on mapping modules');
  await seedPermissionsForKeys(viewerRole.id, ['DASHBOARD_QM', 'DASHBOARD_HOME'], 'READ', moduleMap);
  console.log('  ✅ FIELD_FIX_VIEWER: READ on QM / legacy dashboard');
}

async function seedDashboardRolePermissions(moduleMap) {
  for (const { codes, keys } of DASHBOARD_ASSIGNMENTS) {
    for (const code of codes) {
      const role = await Role.findByCode(code);
      if (!role) {
        continue;
      }
      await seedPermissionsForKeys(role.id, keys, 'FULL', moduleMap);
      console.log(`  ✅ ${code}: FULL on dashboard keys ${keys.join(', ')}`);
    }
  }
}

function resolveNotificationModuleAccess(roleCode, moduleKey) {
  return roleCode === 'GD_USER' && moduleKey !== 'NOTIFICATIONS' ? 'READ' : 'FULL';
}

async function seedNotificationRolePermissions(moduleMap) {
  for (const [code, moduleKeys] of Object.entries(NOTIFICATION_ROLE_MAP)) {
    const role = await Role.findByCode(code);
    if (!role) {
      continue;
    }
    for (const key of moduleKeys) {
      if (!moduleMap.has(key)) {
        continue;
      }
      const access = resolveNotificationModuleAccess(code, key);
      await seedPermissionIfNotExists(role.id, key, access);
    }
    console.log(`  ✅ ${code}: notification modules assigned`);
  }
}

async function seedNonAdminUserMgmtRead(moduleMap) {
  const allRoles = await Role.findAll();
  for (const r of allRoles) {
    if (r.code === 'ADMIN') {
      continue;
    }
    await seedPermissionsForKeys(r.id, USER_MGMT_MODULES, 'READ', moduleMap);
  }
  console.log('  ✅ Non-admin roles: READ on USER_MANAGEMENT / MANAGE_USERS (for profile)');
}

async function seedUniversalSearchBaselines(moduleMap) {
  if (!moduleMap.has('UNIVERSAL_SEARCH')) {
    return;
  }
  for (const code of UNIVERSAL_SEARCH_REVOKE_ROLE_CODES) {
    const role = await Role.findByCode(code);
    if (!role) {
      continue;
    }
    const existing = await RolePermission.findByRoleAndModule(role.id, 'UNIVERSAL_SEARCH');
    if (existing) {
      await RolePermission.deleteByRoleAndModule(role.id, 'UNIVERSAL_SEARCH');
      console.log(`  ✅ ${code}: removed UNIVERSAL_SEARCH (use Manage Roles to grant)`);
    }
  }
  for (const code of UNIVERSAL_SEARCH_DEFAULT_ROLE_CODES) {
    const role = await Role.findByCode(code);
    if (!role) {
      continue;
    }
    await seedPermissionIfNotExists(role.id, 'UNIVERSAL_SEARCH', 'READ');
    console.log(`  ✅ ${code}: READ on UNIVERSAL_SEARCH (baseline default)`);
  }
}

/** Seed role_permissions so each role has access to relevant modules */
async function seedRolePermissions() {
  console.log('🌱 Seeding role permissions...');

  const allModules = await Module.findAll();
  if (allModules.length === 0) {
    console.log('  ⏭️  No modules found, skipping role permissions');
    return;
  }

  const moduleMap = buildModuleKeyMap(allModules);
  const adminRole = await Role.findByCode('ADMIN');

  await seedAdminFullAccess(adminRole, allModules);
  await seedFullAccessRoles(moduleMap);
  await seedFieldFixViewerPermissions(moduleMap);
  await seedDashboardRolePermissions(moduleMap);
  await seedNotificationRolePermissions(moduleMap);
  await seedNonAdminUserMgmtRead(moduleMap);
  await seedUniversalSearchBaselines(moduleMap);

  console.log('✅ Role permissions seeding completed!\n');
}

export default seedRolePermissions;
