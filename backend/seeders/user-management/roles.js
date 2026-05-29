import Role from '../../modules/user-management/models/Role.js';

const roles = [
  {
    name: 'Admin',
    code: 'ADMIN',
    description: 'Full system administrator with all permissions',
    isSystemRole: true
  },
  {
    name: 'QM Creator',
    code: 'CREATOR_QM',
    description: 'Quality Management – creates new field fixes',
    isSystemRole: true
  },
  {
    name: 'PST L4 Approver',
    code: 'PST_L4_APPROVER',
    description: 'PST Level 4 approver for field fixes',
    isSystemRole: true
  },
  {
    name: 'QM L4 Approver',
    code: 'QM_L4_APPROVER',
    description: 'Quality Management Level 4 approver',
    isSystemRole: true
  },
  {
    name: 'QM L3 Approver',
    code: 'QM_L3_APPROVER',
    description: 'Quality Management Level 3 approver',
    isSystemRole: true
  },
  {
    name: 'CS HQ User',
    code: 'CS_HQ_USER',
    description: 'Customer Service HQ user – region-wise documents and release to RC',
    isSystemRole: true
  },
  {
    name: 'CS Approver',
    code: 'CS_APPROVER',
    description: 'Customer Service approver',
    isSystemRole: true
  },
  {
    name: 'RC User',
    code: 'RC_USER',
    description: 'Regional Coordinator user – approves and releases to GD',
    isSystemRole: true
  },
  {
    name: 'GD User',
    code: 'GD_USER',
    description: 'GD user – receives released field fixes',
    isSystemRole: true
  },
  {
    name: 'Field Fix Viewer',
    code: 'FIELD_FIX_VIEWER',
    description: 'Only to view field fix (multiple regions or all regions possible)',
    isSystemRole: true
  }
];

export async function seedRoles() {
  console.log('🌱 Seeding roles...');

  for (const roleData of roles) {
    try {
      const existingRole = await Role.findByCode(roleData.code);
      if (existingRole) {
        console.log(`  ⏭️  Role ${roleData.code} already exists, skipping...`);
        continue;
      }

      const role = await Role.create(roleData);
      console.log(`  ✅ Created role: ${role.name} (${role.code})`);
    } catch (error) {
      console.error(`  ❌ Error creating role ${roleData.code}:`, error.message);
    }
  }

  console.log('✅ Roles seeding completed!\n');
}

export default seedRoles;
