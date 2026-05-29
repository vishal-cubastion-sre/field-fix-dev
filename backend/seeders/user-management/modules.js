import Module from '../../modules/user-management/models/Module.js';

const modules = [
  // 1. Master Model (parent)
  { key: 'MASTER_MODEL', name: 'Master Model', parentKey: null, order: 1 },
  { key: 'CONFIG_GROUP', name: 'Config Group', parentKey: 'MASTER_MODEL', order: 1 },
  { key: 'CONFIG_VALUES', name: 'Config Values', parentKey: 'MASTER_MODEL', order: 2 },
  { key: 'MANAGE_MASTERS', name: 'Manage Masters', parentKey: 'MASTER_MODEL', order: 3 },
  { key: 'API_LOGS', name: 'API Logs', parentKey: 'MASTER_MODEL', order: 4 },
  { key: 'DATA_MIGRATION', name: 'Data Migration', parentKey: 'MASTER_MODEL', order: 5 },
  { key: 'EMAIL_CONFIGURATIONS', name: 'Email Configurations', parentKey: 'MASTER_MODEL', order: 6 },

  // 2. Mapping (parent)
  { key: 'MAPPING', name: 'Mapping', parentKey: null, order: 2 },
  { key: 'COUNTRY_MAPPING', name: 'Country Mapping', parentKey: 'MAPPING', order: 1 },
  { key: 'GENERAL_DISTRIBUTORS', name: 'General Distributors', parentKey: 'MAPPING', order: 2 },

  // 4. Field Fix (parent)
  { key: 'FIELD_FIX', name: 'Field Fix', parentKey: null, order: 4 },
  { key: 'CREATE_NEW_FIELD_FIX', name: 'Create New Field Fix', parentKey: 'FIELD_FIX', order: 1 },
  { key: 'SAVED_FIELD_FIX', name: 'Saved Field Fix', parentKey: 'FIELD_FIX', order: 2 },
  { key: 'PENDING_FOR_APPROVAL', name: 'Pending For Approval', parentKey: 'FIELD_FIX', order: 3 },
  { key: 'RETURNED_FIELD_FIX', name: 'Returned Field Fix', parentKey: 'FIELD_FIX', order: 4 },
  { key: 'ARCHIVED_FIELD_FIX', name: 'Archived Field Fix', parentKey: 'FIELD_FIX', order: 5 },
  { key: 'RELEASED_FIELD_FIX', name: 'Released Field Fix', parentKey: 'FIELD_FIX', order: 6 },
  { key: 'NEW_FIELD_FIX_FROM_CSHQ', name: 'New Field Fix From CSHQ', parentKey: 'FIELD_FIX', order: 7 },
  { key: 'ON_HOLD_FIELD_FIX', name: 'On Hold Field Fix', parentKey: 'FIELD_FIX', order: 8 },
  { key: 'READY_TO_RELEASE', name: 'Ready To Release', parentKey: 'FIELD_FIX', order: 9 },
  { key: 'RELEASED_FIELD_FIX_TO_GD', name: 'Released Field Fix To GD', parentKey: 'FIELD_FIX', order: 10 },
  { key: 'FIELD_FIX_LIMITED_TO_RC', name: 'Field Fix Limited To RC', parentKey: 'FIELD_FIX', order: 11 },
  { key: 'NEW_FIELD_FIX_FROM_QM', name: 'New Field Fix From QM', parentKey: 'FIELD_FIX', order: 12 },

  // 5. Dashboard (parent + role-specific children for Manage Roles)
  { key: 'DASHBOARD', name: 'Dashboard', parentKey: null, order: 5 },
  { key: 'DASHBOARD_HOME', name: 'Dashboard (legacy)', parentKey: 'DASHBOARD', order: 1 },
  { key: 'DASHBOARD_QM', name: 'QM Dashboard', parentKey: 'DASHBOARD', order: 2 },
  { key: 'DASHBOARD_CS', name: 'CS Dashboard', parentKey: 'DASHBOARD', order: 3 },
  { key: 'DASHBOARD_RC', name: 'RC Dashboard', parentKey: 'DASHBOARD', order: 4 },
  { key: 'DASHBOARD_GD', name: 'GD Dashboard', parentKey: 'DASHBOARD', order: 5 },
  { key: 'DASHBOARD_ADMIN', name: 'Admin Dashboard', parentKey: 'DASHBOARD', order: 6 },

  // 6. Field Fix Progress (parent)
  { key: 'FIELD_FIX_PROGRESS', name: 'Field Fix Progress', parentKey: null, order: 6 },
  { key: 'FIELD_FIX_PROGRESS_UPDATE', name: 'Field Fix Progress Update', parentKey: 'FIELD_FIX_PROGRESS', order: 1 },
  { key: 'FIELD_FIX_PROGRESS_UPDATE_RC', name: 'Field Fix Progress Update RC', parentKey: 'FIELD_FIX_PROGRESS', order: 2 },
  { key: 'FALCON_UPDATES', name: 'Falcon Updates', parentKey: 'FIELD_FIX_PROGRESS', order: 3 },
  { key: 'ON_HOLD_FIELD_FIX_PROGRESS', name: 'On Hold Field Fix Progress', parentKey: 'FIELD_FIX_PROGRESS', order: 4 },
  { key: 'ARCHIVED_FIELD_FIX_PROGRESS', name: 'Archived Field Fix Progress', parentKey: 'FIELD_FIX_PROGRESS', order: 5 },

  // 7. User Management (parent)
  { key: 'USER_MANAGEMENT', name: 'User Management', parentKey: null, order: 7 },
  { key: 'MANAGE_USERS', name: 'Manage Users', parentKey: 'USER_MANAGEMENT', order: 1 },
  { key: 'MANAGE_ROLES', name: 'Manage Roles', parentKey: 'USER_MANAGEMENT', order: 2 },
  { key: 'DEACTIVATED_USERS', name: 'Deactivated Users', parentKey: 'USER_MANAGEMENT', order: 3 },

  // 8. Code Generation (parent + default child)
  { key: 'CODE_GENERATION', name: 'Code Generation', parentKey: null, order: 8 },
  { key: 'CODE_GENERATION_MAIN', name: 'Code Generation', parentKey: 'CODE_GENERATION', order: 1 },

  // 9. Reports Gallery (parent + default child)
  { key: 'REPORTS_GALLERY', name: 'Reports Gallery', parentKey: null, order: 9 },
  { key: 'REPORTS_GALLERY_MAIN', name: 'Reports Gallery', parentKey: 'REPORTS_GALLERY', order: 1 },

  // 10. Notifications (parent)
  { key: 'NOTIFICATIONS', name: 'Notifications', parentKey: null, order: 10 },
  { key: 'NOTIFICATION_CREATE', name: 'Create Notification', parentKey: 'NOTIFICATIONS', order: 1 },
  { key: 'NOTIFICATION_CS', name: 'CS Notifications', parentKey: 'NOTIFICATIONS', order: 2 },
  { key: 'NOTIFICATION_RC', name: 'RC Notifications', parentKey: 'NOTIFICATIONS', order: 3 },
  { key: 'NOTIFICATION_GD', name: 'GD Notifications', parentKey: 'NOTIFICATIONS', order: 4 },

  // 11. Universal Search (top-level)
  { key: 'UNIVERSAL_SEARCH', name: 'Universal Search', parentKey: null, order: 11 }
];

export async function seedModules() {
  console.log('🌱 Seeding modules...');
  
  // Sort modules to ensure parents are created before children
  const sortedModules = [...modules].sort((a, b) => {
    if (a.parentKey === null && b.parentKey !== null) return -1;
    if (a.parentKey !== null && b.parentKey === null) return 1;
    return a.order - b.order;
  });

  for (const moduleData of sortedModules) {
    try {
      const existingModule = await Module.findByKey(moduleData.key);
      if (existingModule) {
        console.log(`  ⏭️  Module ${moduleData.key} already exists, skipping...`);
        continue;
      }

      // Verify parent exists if parentKey is specified
      if (moduleData.parentKey) {
        const parent = await Module.findByKey(moduleData.parentKey);
        if (!parent) {
          console.error(`  ❌ Parent module ${moduleData.parentKey} not found for ${moduleData.key}, skipping...`);
          continue;
        }
      }

      const module = await Module.create(moduleData);
      console.log(`  ✅ Created module: ${module.name} (${module.key})`);
    } catch (error) {
      console.error(`  ❌ Error creating module ${moduleData.key}:`, error.message);
    }
  }

  console.log('✅ Modules seeding completed!\n');
}

export default seedModules;

