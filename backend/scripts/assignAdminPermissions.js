import 'dotenv/config';
import Role from '../modules/user-management/models/Role.js';
import Module from '../modules/user-management/models/Module.js';
import RolePermission from '../modules/user-management/models/RolePermission.js';

async function assignAdminPermissions() {
  try {
    console.log('🔐 Assigning FULL permissions to ADMIN role...\n');

    // Find ADMIN role
    const adminRole = await Role.findByCode('ADMIN');
    if (!adminRole) {
      console.error('❌ ADMIN role not found. Please run seeders first.');
      process.exit(1);
    }

    console.log(`✅ Found ADMIN role: ${adminRole.name} (ID: ${adminRole.id})\n`);

    // Get all modules
    const modules = await Module.findAll();
    if (modules.length === 0) {
      console.error('❌ No modules found. Please run seeders first.');
      process.exit(1);
    }

    console.log(`📋 Found ${modules.length} modules. Assigning FULL access...\n`);

    // Assign FULL permission to all modules for ADMIN role
    let assignedCount = 0;
    for (const module of modules) {
      try {
        await RolePermission.create({
          roleId: adminRole.id,
          moduleKey: module.key,
          access: 'FULL'
        });
        console.log(`  ✅ Assigned FULL access to: ${module.name} (${module.key})`);
        assignedCount++;
      } catch (error) {
        console.error(`  ❌ Error assigning permission to ${module.key}:`, error.message);
      }
    }

    console.log(`\n✅ Successfully assigned FULL permissions to ${assignedCount} modules for ADMIN role!`);
    console.log('\n💡 You may need to log out and log back in for permissions to refresh.');
    console.log('💡 Or clear your browser cache/localStorage.\n');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error);
    process.exit(1);
  }
}

assignAdminPermissions()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Error:', error);
    process.exit(1);
  });

