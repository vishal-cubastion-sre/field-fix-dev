import User from '../../modules/user-management/models/User.js';
import Role from '../../modules/user-management/models/Role.js';
import UserRole from '../../modules/user-management/models/UserRole.js';
import { hashPassword } from '../../modules/user-management/utils/password.js';
import { resolveSeedUserPassword } from './seedPassword.js';

const dummyUsers = [
  { email: 'creator@fieldfix.com', name: 'QM Creator', roleCode: 'CREATOR_QM' },
  { email: 'pstl4@fieldfix.com', name: 'PST L4 Approver', roleCode: 'PST_L4_APPROVER' },
  { email: 'qml4@fieldfix.com', name: 'QM L4 Approver', roleCode: 'QM_L4_APPROVER' },
  { email: 'qml3@fieldfix.com', name: 'QM L3 Approver', roleCode: 'QM_L3_APPROVER' },
  { email: 'cshq@fieldfix.com', name: 'CS HQ User', roleCode: 'CS_HQ_USER' },
  { email: 'csapprover@fieldfix.com', name: 'CS Approver', roleCode: 'CS_APPROVER' },
  { email: 'rc@fieldfix.com', name: 'RC User', roleCode: 'RC_USER' },
  { email: 'gd@fieldfix.com', name: 'GD User', roleCode: 'GD_USER' },
  { email: 'viewer@fieldfix.com', name: 'Field Fix Viewer', roleCode: 'FIELD_FIX_VIEWER' }
];

export async function seedDummyUsers(seedPassword) {
  console.log('🌱 Creating dummy users (one per role)...');

  const { password } = seedPassword ?? resolveSeedUserPassword();
  const passwordHash = await hashPassword(password);

  for (const { email, name, roleCode } of dummyUsers) {
    try {
      const existing = await User.findByEmail(email);
      if (existing) {
        console.log(`  ⏭️  ${email} already exists, skipping...`);
        continue;
      }

      const role = await Role.findByCode(roleCode);
      if (!role) {
        console.log(`  ⚠️  Role ${roleCode} not found, skipping ${email}`);
        continue;
      }

      const user = await User.create({
        name,
        email,
        passwordHash,
        language: 'en',
        isActive: true
      });

      await UserRole.add(user.id, role.id);

      console.log(`  ✅ ${email} (${roleCode})`);
    } catch (error) {
      console.error(`  ❌ Error creating ${email}:`, error.message);
    }
  }

  console.log('✅ Dummy users seeding completed!\n');
  console.log('📋 Demo logins (shared password for all seeded users below):');
  dummyUsers.forEach((u) => console.log(`   ${u.email} (${u.roleCode})`));
  console.log(`   Password: ${password}`);
  console.log('');
}

export default seedDummyUsers;
