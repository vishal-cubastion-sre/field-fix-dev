import ApiRegistry from '../models/ApiRegistry.js';
import RolePermission from '../models/RolePermission.js';
import Module from '../models/Module.js';
import permissionCache from '../utils/cache.js';

const publicEndpoints = [
  { method: 'POST', path: '/api/auth/login' },
  { method: 'GET', path: '/health' }
];

const isPublicEndpoint = (method, path) => {
  return publicEndpoints.some(
    endpoint => endpoint.method === method && endpoint.path === path
  );
};

/** GET list/read paths used by QMDashboard + Create Field Fix; allow CREATE_NEW_FIELD_FIX READ as well as MANAGE_MASTERS. */
const MASTER_REFERENCE_GET_PATHS = new Set([
  '/api/masters/regioncenter',
  '/api/masters/countries',
  '/api/masters/smtype',
  '/api/masters/categories',
  '/api/master/regions',
  '/api/master/countries',
  '/api/master/vehicle-models',
  '/api/master/aggregates',
  '/api/master/sub-aggregates',
]);

function isMasterReferenceReadPath(method, path) {
  return method === 'GET' && MASTER_REFERENCE_GET_PATHS.has(path);
}

/** Numeric notification id only (excludes /user, /pending, etc.) */
function isCampaignNotificationDetailGet(method, path) {
  return method === 'GET' && /^\/api\/campaign-notifications\/\d+$/.test(path);
}

function isCampaignNotificationReleaseToRcPost(method, path) {
  return method === 'POST' && /^\/api\/campaign-notifications\/\d+\/release-to-rc$/.test(path);
}

function isFieldFixCampaignNotificationsGet(method, path) {
  return (
    method === 'GET' &&
    (/^\/api\/field-fixes\/[^/]+\/campaign-notifications$/.test(path) ||
      /^\/api\/field-fixes\/[^/]+\/campaign-notifications\/available-regions$/.test(path) ||
      /^\/api\/field-fixes\/[^/]+\/campaign-notifications\/[^/]+\/available-countries$/.test(path))
  );
}

function isFieldFixCampaignNotificationsCreatePost(method, path) {
  return (
    method === 'POST' &&
    (/^\/api\/field-fixes\/[^/]+\/campaign-notifications$/.test(path) ||
      /^\/api\/field-fixes\/[^/]+\/campaign-notifications\/translate-content$/.test(path))
  );
}

async function hasFieldFixCampaignNotificationReadAccess(userRoles) {
  return (
    (await checkPermission(userRoles, 'NOTIFICATION_CS', 'READ')) ||
    (await checkPermission(userRoles, 'NOTIFICATION_RC', 'READ')) ||
    (await checkPermission(userRoles, 'NOTIFICATION_GD', 'READ'))
  );
}

function resolveRequestPath(req) {
  let path = req.originalUrl ? req.originalUrl.split('?')[0] : req.path;
  if (!path.startsWith('/api')) {
    const basePath = req.baseUrl || '';
    const relativePath = req.path || '/';
    path = (basePath + relativePath).split('?')[0];
  }
  return path;
}

function isSelfUserUpdate(method, path, userId) {
  if (method !== 'PUT' || !path.startsWith('/api/users/') || path === '/api/users') {
    return false;
  }
  const pathParts = path.split('/');
  const userIdParam = parseInt(pathParts[pathParts.length - 1]);
  return !isNaN(userIdParam) && pathParts.length === 4 && userIdParam === userId;
}

async function tryMasterReferenceReadOverride(method, path, moduleKey, requiredAccess, userRoles) {
  if (!isMasterReferenceReadPath(method, path) || moduleKey !== 'MANAGE_MASTERS' || requiredAccess !== 'READ') {
    return null;
  }
  return checkPermission(userRoles, 'CREATE_NEW_FIELD_FIX', 'READ');
}

async function tryCampaignNotificationReleaseToRcOverride(method, path, moduleKey, requiredAccess, userRoles) {
  if (!isCampaignNotificationReleaseToRcPost(method, path) || moduleKey !== 'NOTIFICATION_CS' || requiredAccess !== 'FULL') {
    return null;
  }
  return checkPermission(userRoles, 'CREATE_NEW_FIELD_FIX', 'FULL');
}

async function tryFieldFixCampaignNotificationsOverride(method, path, moduleKey, requiredAccess, userRoles) {
  if (isFieldFixCampaignNotificationsGet(method, path) && moduleKey === 'NOTIFICATION_CS' && requiredAccess === 'READ') {
    return hasFieldFixCampaignNotificationReadAccess(userRoles);
  }
  if (
    isFieldFixCampaignNotificationsCreatePost(method, path) &&
    moduleKey === 'NOTIFICATION_CS' &&
    requiredAccess === 'FULL'
  ) {
    return checkPermission(userRoles, 'NOTIFICATION_RC', 'FULL');
  }
  return null;
}

async function tryCampaignNotificationDetailOverride(method, path, moduleKey, requiredAccess, userRoles) {
  if (!isCampaignNotificationDetailGet(method, path) || moduleKey !== 'NOTIFICATION_GD' || requiredAccess !== 'READ') {
    return null;
  }
  return (
    (await checkPermission(userRoles, 'NOTIFICATION_CS', 'READ')) ||
    (await checkPermission(userRoles, 'NOTIFICATION_RC', 'READ')) ||
    (await checkPermission(userRoles, 'NOTIFICATION_CREATE', 'READ')) ||
    (await checkPermission(userRoles, 'CREATE_NEW_FIELD_FIX', 'READ'))
  );
}

async function tryAvailableRegionsOverride(method, path, moduleKey, requiredAccess, userRoles) {
  if (method !== 'GET' || path !== '/api/campaign-notifications/available-regions' || moduleKey !== 'NOTIFICATION_CS' || requiredAccess !== 'READ') {
    return null;
  }
  return checkPermission(userRoles, 'CREATE_NEW_FIELD_FIX', 'READ');
}

const accessOverrideHandlers = [
  tryMasterReferenceReadOverride,
  tryCampaignNotificationReleaseToRcOverride,
  tryFieldFixCampaignNotificationsOverride,
  tryCampaignNotificationDetailOverride,
  tryAvailableRegionsOverride,
];

async function applyAccessOverrides(method, path, moduleKey, requiredAccess, userRoles) {
  for (const handler of accessOverrideHandlers) {
    const result = await handler(method, path, moduleKey, requiredAccess, userRoles);
    if (result !== null) {
      return result;
    }
  }
  return false;
}

const rbac = async (req, res, next) => {
  try {
    const method = req.method;
    const path = resolveRequestPath(req);

    if (process.env.NODE_ENV === 'development') {
      console.log(`[RBAC] ${method} ${path}`);
    }

    if (isPublicEndpoint(method, path)) {
      return next();
    }

    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (isSelfUserUpdate(method, path, req.user.id)) {
      return next();
    }

    const apiRegistry = await ApiRegistry.matchApi(method, path);

    if (!apiRegistry) {
      return res.status(403).json({
        error: 'Access denied. API endpoint not registered.',
      });
    }

    const { module_key: moduleKey, required_access: requiredAccess } = apiRegistry;
    const userRoles = req.user.roles || [];

    if (userRoles.length === 0) {
      return res.status(403).json({ error: 'Access denied. No roles assigned.' });
    }

    let hasAccess = await checkPermission(userRoles, moduleKey, requiredAccess);
    if (!hasAccess) {
      hasAccess = await applyAccessOverrides(method, path, moduleKey, requiredAccess, userRoles);
    }

    if (!hasAccess) {
      return res.status(403).json({
        error: 'Access denied. Insufficient permissions.',
      });
    }

    next();
  } catch (error) {
    console.error('RBAC middleware error:', error);
    return res.status(500).json({ error: 'Authorization error' });
  }
};

async function getRoleAccess(roleId, moduleKey, module) {
  const cached = permissionCache.get(roleId, moduleKey);
  if (cached !== null) {
    return cached;
  }

  if (module.parent_key) {
    const parentPermission = await RolePermission.findByRoleAndModule(roleId, module.parent_key);
    if (!parentPermission || parentPermission.access === 'NONE') {
      permissionCache.set(roleId, moduleKey, 'NONE');
      return 'NONE';
    }
  }

  const permission = await RolePermission.findByRoleAndModule(roleId, moduleKey);
  const roleAccess = permission ? permission.access : 'NONE';
  permissionCache.set(roleId, moduleKey, roleAccess);
  return roleAccess;
}

function satisfiesRequiredAccess(highestAccess, requiredAccess) {
  if (requiredAccess === 'READ') {
    return highestAccess === 'READ' || highestAccess === 'FULL';
  }
  if (requiredAccess === 'FULL') {
    return highestAccess === 'FULL';
  }
  return false;
}

async function checkPermission(userRoles, moduleKey, requiredAccess) {
  const module = await Module.findByKey(moduleKey);
  if (!module) {
    return false;
  }

  let highestAccess = 'NONE';

  for (const role of userRoles) {
    const roleAccess = await getRoleAccess(role.id, moduleKey, module);

    if (roleAccess === 'FULL') {
      return true;
    }
    if (roleAccess === 'READ' && highestAccess !== 'FULL') {
      highestAccess = 'READ';
    }
  }

  return satisfiesRequiredAccess(highestAccess, requiredAccess);
}

export default rbac;
