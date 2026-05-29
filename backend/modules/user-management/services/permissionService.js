import RolePermission from '../models/RolePermission.js';
import Role from '../models/Role.js';
import Module from '../models/Module.js';
import permissionCache from '../utils/cache.js';

const VALID_ACCESS_LEVELS = ['FULL', 'READ', 'NONE'];

function validatePermissionsInput(permissions) {
  if (!permissions || !Array.isArray(permissions) || permissions.length === 0) {
    throw new Error('Permissions array is required');
  }
}

function validatePermissionEntries(permissions, roleMap, moduleMap) {
  for (const perm of permissions) {
    if (!roleMap.has(perm.roleId)) {
      throw new Error(`Role with id ${perm.roleId} not found`);
    }
    if (!moduleMap.has(perm.moduleKey)) {
      throw new Error(`Module with key ${perm.moduleKey} not found`);
    }
    if (!VALID_ACCESS_LEVELS.includes(perm.access)) {
      throw new Error(`Invalid access value: ${perm.access}. Must be FULL, READ, or NONE`);
    }
  }
}

function isGrantedAccess(access) {
  return access === 'READ' || access === 'FULL';
}

function getModuleParentKey(module) {
  return module?.parent_key || module?.parentKey || null;
}

function resolveHighestAccess(accessA, accessB) {
  if (accessA === 'FULL' || accessB === 'FULL') {
    return 'FULL';
  }
  if (accessA === 'READ' || accessB === 'READ') {
    return 'READ';
  }
  return 'NONE';
}

function buildInitialPermissionMap(permissions) {
  const permissionUpdates = new Map();
  for (const perm of permissions) {
    permissionUpdates.set(`${perm.roleId}-${perm.moduleKey}`, perm);
  }
  return permissionUpdates;
}

function grantParentAccessForPermission(perm, moduleKeyToModule, permissionUpdates) {
  if (!isGrantedAccess(perm.access)) {
    return;
  }

  const parentKeyValue = getModuleParentKey(moduleKeyToModule.get(perm.moduleKey));
  if (!parentKeyValue) {
    return;
  }

  const parentKey = `${perm.roleId}-${parentKeyValue}`;
  const existingParentPerm = permissionUpdates.get(parentKey);

  if (existingParentPerm) {
    existingParentPerm.access = resolveHighestAccess(perm.access, existingParentPerm.access);
    return;
  }

  permissionUpdates.set(parentKey, {
    roleId: perm.roleId,
    moduleKey: parentKeyValue,
    access: perm.access,
  });
}

function applyParentAccessGrants(permissions, moduleKeyToModule, permissionUpdates) {
  for (const perm of permissions) {
    grantParentAccessForPermission(perm, moduleKeyToModule, permissionUpdates);
  }
}

function invalidateAffectedPermissionCache(allPermissions) {
  const affectedRoles = new Set(allPermissions.map(p => p.roleId));
  const affectedModules = new Set(allPermissions.map(p => p.moduleKey));

  for (const roleId of affectedRoles) {
    for (const moduleKey of affectedModules) {
      permissionCache.invalidate(roleId, moduleKey);
    }
  }
}

class PermissionService {
  async getMatrix() {
    // Get all roles and modules
    const roles = await Role.findAll();
    const modules = await Module.findAll();

    // Get all permissions
    const permissions = await RolePermission.getMatrix();
    const permissionMap = new Map();
    
    permissions.forEach(perm => {
      const key = `${perm.role_id || perm.roleId}-${perm.module_key || perm.moduleKey}`;
      permissionMap.set(key, perm.access);
    });

    // Build matrix: roles × modules
    const matrix = [];

    for (const role of roles) {
      for (const module of modules) {
        const key = `${role.id}-${module.key}`;
        const access = permissionMap.get(key) || 'NONE';
        
        matrix.push({
          id: `${role.id}-${module.key}`, // Composite key for frontend
          roleId: role.id,
          roleName: role.name,
          roleCode: role.code,
          moduleKey: module.key,
          moduleName: module.name,
          access: access
        });
      }
    }

    return matrix;
  }

  async getByRole(roleId) {
    const role = await Role.findById(roleId);
    if (!role) {
      throw new Error('Role not found');
    }

    const permissions = await RolePermission.findByRole(roleId);
    const modules = await Module.findAll();

    const permissionMap = new Map();
    permissions.forEach(perm => {
      permissionMap.set(perm.module_key || perm.moduleKey, perm.access);
    });

    return modules.map(module => ({
      moduleKey: module.key,
      moduleName: module.name,
      access: permissionMap.get(module.key) || 'NONE'
    }));
  }

  async bulkUpdate(permissions) {
    validatePermissionsInput(permissions);

    const roles = await Role.findAll();
    const modules = await Module.findAll();
    const roleMap = new Map(roles.map(r => [r.id, r]));
    const moduleMap = new Map(modules.map(m => [m.key, m]));

    validatePermissionEntries(permissions, roleMap, moduleMap);

    const moduleKeyToModule = new Map(modules.map(m => [m.key, m]));
    const permissionUpdates = buildInitialPermissionMap(permissions);
    applyParentAccessGrants(permissions, moduleKeyToModule, permissionUpdates);

    const allPermissions = Array.from(permissionUpdates.values());
    await RolePermission.bulkUpdate(allPermissions);

    invalidateAffectedPermissionCache(allPermissions);

    return this.getMatrix();
  }

  async update(id, access) {
    if (!['FULL', 'READ', 'NONE'].includes(access)) {
      throw new Error('Invalid access value. Must be FULL, READ, or NONE');
    }

    const permission = await RolePermission.update(id, access);
    if (!permission) {
      throw new Error('Permission not found');
    }

    // If access is being granted (READ or FULL), automatically grant parent access
    if (access === 'READ' || access === 'FULL') {
      const modules = await Module.findAll();
      const moduleMap = new Map(modules.map(m => [m.key, m]));
      const moduleKey = permission.module_key || permission.moduleKey;
      const roleId = permission.role_id || permission.roleId;
      const module = moduleMap.get(moduleKey);
      
      // If this module has a parent, grant parent access
      if (module && (module.parent_key || module.parentKey)) {
        const parentKeyValue = module.parent_key || module.parentKey;
        // Get existing parent permission to determine current access
        const existingParentPerm = await RolePermission.findByRoleAndModule(
          roleId,
          parentKeyValue
        );
        
        // Determine the access level for parent
        let parentAccess = access; // Default to same as child
        
        if (existingParentPerm) {
          // Use highest permission level (FULL > READ > NONE)
          if (existingParentPerm.access === 'FULL' || access === 'FULL') {
            parentAccess = 'FULL';
          } else if (existingParentPerm.access === 'READ' || access === 'READ') {
            parentAccess = 'READ';
          }
        }
        
        // Update parent permission
        await RolePermission.bulkUpdate([{
          roleId: roleId,
          moduleKey: parentKeyValue,
          access: parentAccess
        }]);
        
        // Invalidate cache for parent module
        permissionCache.invalidate(roleId, parentKeyValue);
      }
    }

    // Invalidate cache for the updated permission
    permissionCache.invalidate(roleId, moduleKey);

    return permission;
  }
}

export default new PermissionService();

