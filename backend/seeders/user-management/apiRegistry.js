import ApiRegistry from '../../modules/user-management/models/ApiRegistry.js';

// Complete API mappings for the system
// These are the initial APIs that need to be registered for RBAC to work
const apiMappings = [
  // Auth APIs
  { method: 'POST', path: '/api/auth/login', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/auth/register', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/auth/me', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/auth/me/permissions', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },

  // Role APIs
  { method: 'GET', path: '/api/roles', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/roles/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/roles', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/roles/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/roles/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },

  // Module APIs
  { method: 'GET', path: '/api/modules', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/modules/:key', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/modules', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/modules/:key', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/modules/:key', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },

  // Permission APIs
  { method: 'GET', path: '/api/permissions', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/permissions/role/:roleId', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/permissions', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/permissions/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/permissions/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },

  // User APIs
  { method: 'GET', path: '/api/users/active', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'PATCH', path: '/api/users/active', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/users/broadcast-notification', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/users', moduleKey: 'MANAGE_USERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/users/:id', moduleKey: 'MANAGE_USERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/users', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/users/:id', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },
  { method: 'PATCH', path: '/api/users/:id/activate', moduleKey: 'DEACTIVATED_USERS', requiredAccess: 'FULL' },
  { method: 'PATCH', path: '/api/users/:id/deactivate', moduleKey: 'DEACTIVATED_USERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/users/:id', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/users/:id/roles', moduleKey: 'MANAGE_USERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/users/:id/roles', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/users/:id/roles/:roleId', moduleKey: 'MANAGE_USERS', requiredAccess: 'FULL' },

  // API Registry APIs (CRITICAL - needed to access API Registry screen)
  { method: 'GET', path: '/api/api-registry', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/api-registry/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/api-registry/module/:moduleKey', moduleKey: 'MANAGE_ROLES', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/api-registry', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/api-registry/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/api-registry/:id', moduleKey: 'MANAGE_ROLES', requiredAccess: 'FULL' },

  // Master Management APIs - Region
  { method: 'GET', path: '/api/masters/region', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/region/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/region', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/region/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/region/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - Region Center
  { method: 'GET', path: '/api/masters/regioncenter', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/regioncenter/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/regioncenter', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/regioncenter/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/regioncenter/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - Countries
  { method: 'GET', path: '/api/masters/countries', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/countries-by-regions', moduleKey: 'MANAGE_USERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/countries/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/countries', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/countries/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/countries/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - Model
  { method: 'GET', path: '/api/masters/model', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/model/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/model', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/model/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/model/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - SM Type
  { method: 'GET', path: '/api/masters/smtype', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/smtype/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/smtype', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/smtype/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/smtype/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - Aggregate
  { method: 'GET', path: '/api/masters/aggregate', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/aggregate/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/aggregate', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/aggregate/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/aggregate/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - Sub Aggregate
  { method: 'GET', path: '/api/masters/subaggregate', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/subaggregate/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/subaggregate', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/subaggregate/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/subaggregate/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Master Management APIs - Categories
  { method: 'GET', path: '/api/masters/categories', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/masters/categories/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/masters/categories', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/masters/categories/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/masters/categories/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Mapping APIs - Country RC Mapping
  { method: 'GET', path: '/api/country-rc-mappings/dropdowns', moduleKey: 'COUNTRY_MAPPING', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/country-rc-mappings', moduleKey: 'COUNTRY_MAPPING', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/country-rc-mappings/:id', moduleKey: 'COUNTRY_MAPPING', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/country-rc-mappings', moduleKey: 'COUNTRY_MAPPING', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/country-rc-mappings/:id', moduleKey: 'COUNTRY_MAPPING', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/country-rc-mappings/:id', moduleKey: 'COUNTRY_MAPPING', requiredAccess: 'FULL' },

  // Code Generation APIs - Master CFT
  { method: 'GET', path: '/api/master/wsc-market-buckets', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master-cft/list', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master-cft/all', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master-cft/material-descriptions', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master-cft/material-descriptions/:id', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master-cft/:cftNumber', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/get-regions-from-countries', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/get-segment-code', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/get-seihin-code', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/get-hanbai-code', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/calculate-country-of-origin', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/generate-wsc-codes', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/master-cft/generate-kit-part-number', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/master-cft/generate-accounting-order', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/master-cft', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/master-cft/:cftNumber/d2s-preview', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master-cft/:cftNumber/sync-to-d2s', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/master-cft/:cftNumber/retry-d2s', moduleKey: 'CODE_GENERATION_MAIN', requiredAccess: 'FULL' },

  // Dashboard APIs (stats, recent activity, charts)
  { method: 'GET', path: '/api/dashboard/stats', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/recent-activity', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/recent-remarks', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/vin-trend', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/campaign-progress', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/parts-overview', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/budget-overview', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/preparation-status', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/dashboard/d2s-kpi/status', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/dashboard/d2s-kpi/ingest', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },

  // ========== Field Fix screens APIs (Create, List, Detail, Approval, RC, CSHQ, etc.) ==========
  // Field Fixes - CRUD, list, approval workflow, region releases, documents
  { method: 'GET', path: '/api/field-fixes/exists', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/paged', moduleKey: 'FIELD_FIX_LIMITED_TO_RC', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/widget-summary', moduleKey: 'FIELD_FIX_LIMITED_TO_RC', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/widget-summary', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/tab-counts', moduleKey: 'FIELD_FIX_LIMITED_TO_RC', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/export', moduleKey: 'FIELD_FIX_LIMITED_TO_RC', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/approval-history', moduleKey: 'PENDING_FOR_APPROVAL', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/versions', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/versions/:versionLabel', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/versions/:versionLabel/diff', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/region-releases', moduleKey: 'RELEASED_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/gd-recipients', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/vins/export', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/campaign-notifications', moduleKey: 'NOTIFICATION_CS', requiredAccess: 'READ' },
  {
    method: 'GET',
    path: '/api/field-fixes/:id/campaign-notifications/available-regions',
    moduleKey: 'NOTIFICATION_CS',
    requiredAccess: 'READ',
  },
  {
    method: 'GET',
    path: '/api/field-fixes/:id/campaign-notifications/:notificationId/available-countries',
    moduleKey: 'NOTIFICATION_CS',
    requiredAccess: 'READ',
  },
  { method: 'POST', path: '/api/field-fixes/:id/campaign-notifications', moduleKey: 'NOTIFICATION_CS', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/campaign-notifications/translate-content', moduleKey: 'NOTIFICATION_CS', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/field-fixes/:id/documents/:type/download', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/field-fixes/:id/documents/upload', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/field-fixes/falcon/config', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/field-fixes/falcon/preview', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/field-fixes/falcon/validate-vins', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/falcon/sync', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/falcon/sync', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/field-fixes/:id', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/approve', moduleKey: 'PENDING_FOR_APPROVAL', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/return', moduleKey: 'PENDING_FOR_APPROVAL', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/re-release', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/remind', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/field-fixes/:id/cshq-return-to-qm-creator', moduleKey: 'NEW_FIELD_FIX_FROM_CSHQ', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/field-fixes/:id/region-releases', moduleKey: 'RELEASED_FIELD_FIX', requiredAccess: 'FULL' },
  {
    method: 'GET',
    path: '/api/field-fixes/:id/regions/:regionId/documents/rc-share-picklist',
    moduleKey: 'RELEASED_FIELD_FIX',
    requiredAccess: 'READ',
  },
  {
    method: 'POST',
    path: '/api/field-fixes/:id/regions/:regionId/share-to-rc',
    moduleKey: 'RELEASED_FIELD_FIX',
    requiredAccess: 'FULL',
  },
  {
    method: 'GET',
    path: '/api/field-fixes/:id/documents/gd-cascade-picklist',
    moduleKey: 'FIELD_FIX_LIMITED_TO_RC',
    requiredAccess: 'READ',
  },
  { method: 'POST', path: '/api/field-fixes/:id/vins/upload', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/field-fixes/:id', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },

  // Parts (field fix procedures/parts - used by Create Field Fix and Detail)
  { method: 'GET', path: '/api/parts/field-fix/:fieldFixId', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'PUT', path: '/api/parts/field-fix/:fieldFixId', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/parts', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/parts/bulk', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/parts/:id', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/parts/:id', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },

  // Master data (legacy /api/master - regions, countries, vehicle models, etc. for Create Field Fix dropdowns)
  { method: 'GET', path: '/api/master/regions', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master/countries', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master/vehicle-models', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master/aggregates', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master/sub-aggregates', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/master/user-roles', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master/generate-wsc-code', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/master/generate-kit-part-number', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },

  // VINs (search/validate - used by Create Field Fix and RC screens)
  { method: 'GET', path: '/api/vins/:vin', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/vins/validate', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },

  // Notifications (dashboard/header - same app as field fix)
  { method: 'GET', path: '/api/notifications', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'PUT', path: '/api/notifications/:id/read', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/notifications/mark-all-read', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/notifications', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/notifications/cleanup', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },

  // Data Management Console APIs (module: DATA_MIGRATION)
  // Schema explorer (read-only)
  { method: 'GET', path: '/api/data-management/schema/domains', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/schema/row-counts', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/schema/recent-activity', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/schema/graph', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/schema/tables/:tableName', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  // Table browser + export + audit (read-only)
  { method: 'GET', path: '/api/data-management/tables/:tableName/rows', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/tables/:tableName/export', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/tables/:tableName/audit', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  // Table mutations (allowlist enforced in TablePolicyService; FULL only)
  { method: 'POST', path: '/api/data-management/tables/:tableName/rows', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  { method: 'PATCH', path: '/api/data-management/tables/:tableName/rows/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/data-management/tables/:tableName/rows/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  // CSV import (preview = READ, commit = FULL)
  { method: 'POST', path: '/api/data-management/import/:tableName/preview', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/data-management/import/:tableName/commit', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  // Demo loader (validate = READ, import/reset = FULL)
  { method: 'GET', path: '/api/data-management/demo/validate', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/data-management/demo/import', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/data-management/demo/reset', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  // Migration mapper (list/get = READ, create/update/delete = FULL)
  { method: 'GET', path: '/api/data-management/migrations/mappings', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/migrations/mappings/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/data-management/migrations/mappings', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/data-management/migrations/mappings/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/data-management/migrations/mappings/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  // Migration runs (list/get = READ, execute = FULL)
  { method: 'GET', path: '/api/data-management/migrations/runs', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/migrations/runs/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/data-management/migrations/runs', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  // Optional legacy DB browser (read-only)
  { method: 'GET', path: '/api/data-management/legacy/status', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/legacy/tables', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/legacy/tables/:tableName/rows', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  // FFP 1.0 Importer (upload + cancel = FULL, listing/getting = READ)
  { method: 'POST', path: '/api/data-management/legacy-import/upload', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/data-management/legacy-import/runs', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/data-management/legacy-import/runs/:id', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/data-management/legacy-import/runs/:id/cancel', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },

  { method: 'GET', path: '/api/data-management/d2s-kpi/status', moduleKey: 'DATA_MIGRATION', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/data-management/d2s-kpi/ingest', moduleKey: 'DATA_MIGRATION', requiredAccess: 'FULL' },

  // Universal Search APIs
  { method: 'GET', path: '/api/search/quick', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/field-fixes', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/vins', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/field-fixes/export', moduleKey: 'REPORTS_GALLERY_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/vins/export', moduleKey: 'REPORTS_GALLERY_MAIN', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/field-fixes/export', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/vins/export', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/search/recents', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/search/recents', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'DELETE', path: '/api/search/recents', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },
  { method: 'DELETE', path: '/api/search/recents/:id', moduleKey: 'UNIVERSAL_SEARCH', requiredAccess: 'READ' },

  // Documents (templates - used by Field Fix documents)
  { method: 'GET', path: '/api/documents/templates/:templateName', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },

  // Document generation rebuild — generated docs, history, scopes
  { method: 'POST', path: '/api/field-fixes/:id/documents/generate', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/field-fixes/:id/documents/scopes', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/documents/by-id/:docId/preview', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/documents/by-id/:docId/history', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },

  // Template Master admin
  { method: 'GET', path: '/api/templates', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/templates/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/templates/:id/download', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/templates', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/templates/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/templates/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Signatures (per-user profile + per-FF listing)
  { method: 'GET', path: '/api/me/signature', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/me/signature/image', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'PUT', path: '/api/me/signature', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'DELETE', path: '/api/me/signature', moduleKey: 'USER_MANAGEMENT', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/field-fixes/:id/signatures', moduleKey: 'CREATE_NEW_FIELD_FIX', requiredAccess: 'READ' },

  // Notification recipient master
  { method: 'GET', path: '/api/notification-recipients', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/notification-recipients', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PUT', path: '/api/notification-recipients/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'DELETE', path: '/api/notification-recipients/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // WSC bucket master
  { method: 'GET', path: '/api/wsc-buckets', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/wsc-buckets/:id/countries', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'READ' },
  { method: 'PUT', path: '/api/wsc-buckets/:id', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },
  { method: 'PATCH', path: '/api/wsc-buckets/countries/:countryId', moduleKey: 'MANAGE_MASTERS', requiredAccess: 'FULL' },

  // Campaign Notification APIs
  { method: 'POST', path: '/api/campaign-notifications', moduleKey: 'NOTIFICATION_CREATE', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/campaign-notifications/translate-content', moduleKey: 'NOTIFICATION_CREATE', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/campaign-notifications', moduleKey: 'NOTIFICATION_CREATE', requiredAccess: 'READ' },
  { method: 'POST', path: '/api/campaign-notifications/:id/release-to-cs', moduleKey: 'NOTIFICATION_CREATE', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/campaign-notifications/:id/release-to-rc', moduleKey: 'NOTIFICATION_CS', requiredAccess: 'FULL' },
  { method: 'POST', path: '/api/campaign-notifications/:id/release-to-gd', moduleKey: 'NOTIFICATION_RC', requiredAccess: 'FULL' },
  { method: 'GET', path: '/api/campaign-notifications/user', moduleKey: 'NOTIFICATION_GD', requiredAccess: 'READ' },
  { method: 'PUT', path: '/api/campaign-notifications/user/mark-all-read', moduleKey: 'NOTIFICATION_GD', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/campaign-notifications/pending/:level', moduleKey: 'NOTIFICATION_CS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/campaign-notifications/available-regions', moduleKey: 'NOTIFICATION_CS', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/campaign-notifications/:id', moduleKey: 'NOTIFICATION_GD', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/campaign-notifications/:id/available-countries', moduleKey: 'NOTIFICATION_RC', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/campaign-notifications/:id/vin-list/download', moduleKey: 'NOTIFICATION_GD', requiredAccess: 'READ' },
  { method: 'GET', path: '/api/campaign-notifications/:id/documents/:docId/download', moduleKey: 'NOTIFICATION_GD', requiredAccess: 'READ' },
  { method: 'PUT', path: '/api/campaign-notifications/user/:id/read', moduleKey: 'NOTIFICATION_GD', requiredAccess: 'READ' }
];

export async function seedApiRegistry() {
  console.log('🌱 Seeding API registry...');
  
  for (const apiData of apiMappings) {
    try {
      const existingApi = await ApiRegistry.findByMethodAndPath(apiData.method, apiData.path);
      if (existingApi) {
        console.log(`  ⏭️  API ${apiData.method} ${apiData.path} already exists, skipping...`);
        continue;
      }

      const api = await ApiRegistry.create(apiData);
      console.log(`  ✅ Registered API: ${apiData.method} ${apiData.path} -> ${apiData.moduleKey}`);
    } catch (error) {
      console.error(`  ❌ Error registering API ${apiData.method} ${apiData.path}:`, error.message);
    }
  }

  console.log('✅ API registry seeding completed!\n');
}

export default seedApiRegistry;

