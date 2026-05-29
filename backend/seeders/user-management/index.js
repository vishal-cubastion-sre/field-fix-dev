import 'dotenv/config';
import { runMigrations } from '../../migrations/migrate.js';
import seedRoles from './roles.js';
import seedModules from './modules.js';
import { runScreenAccessBaselineOnce } from './screenAccessBaseline.js';
import { seedDummyUsers } from './dummyUsers.js';
import seedRegionCenters from './regionCenters.js';
import seedCountries from './countries.js';
import seedCountryRcMappings from './countryRcMappings.js';
import Role from '../../modules/user-management/models/Role.js';
import User from '../../modules/user-management/models/User.js';
import UserRole from '../../modules/user-management/models/UserRole.js';
import { hashPassword } from '../../modules/user-management/utils/password.js';
import { resolveSeedUserPassword } from './seedPassword.js';

async function seed() {
  try {
    console.log('🚀 Starting database seeding...\n');

    const seedCredentials = resolveSeedUserPassword();
    if (seedCredentials.source === 'generated') {
      console.log('  ⚠️  SEED_USER_PASSWORD not set; using a one-time generated password (printed when users are created).\n');
    }
 
    // Run migrations first
    console.log('📦 Running database migrations...\n');
    await runMigrations();
    console.log('');

    // Seed roles
    await seedRoles();

    // Seed modules
    await seedModules();

    // API registry syncs every run; role permissions baseline remains one-time.
    await runScreenAccessBaselineOnce();

    // Create default admin user if not exists
    await createDefaultAdmin(seedCredentials);

    // Seed master data (requires admin user for created_by)
    await seedRegionCenters();
    await seedCountries();
    await seedCountryRcMappings();

    // Create dummy users for each role
    await seedDummyUsers(seedCredentials);

    console.log('✅ All seeding completed successfully!');
  } catch (error) {
    console.error('❌ Seeding failed:', error);
    throw error;
  }
}

async function createDefaultAdmin(seedCredentials) {
  console.log('🌱 Creating default admin user...');
  
  try {
    const adminRole = await Role.findByCode('ADMIN');
    if (!adminRole) {
      console.error('  ❌ Admin role not found. Please seed roles first.');
      return;
    }

    const existingAdmin = await User.findByEmail('admin@fieldfix.com');
    if (existingAdmin) {
      console.log('  ⏭️  Default admin user already exists, skipping...');
      return;
    }

    const { password } = seedCredentials;

    const passwordHash = await hashPassword(password);
    const admin = await User.create({
      name: 'System Administrator',
      email: 'admin@fieldfix.com',
      passwordHash,
      language: 'en',
      isActive: true
    });

    // Assign ADMIN role
    await UserRole.add(admin.id, adminRole.id);

    console.log(`  ✅ Created default admin user: ${admin.email}`);
    console.log(`  📝 Default credentials: ${admin.email} / ${password}`);
  } catch (error) {
    console.error('  ❌ Error creating default admin:', error.message);
  }
}

// Run if called directly
const isMainModule = process.argv[1] && (
  process.argv[1].includes('index.js') || 
  process.argv[1].endsWith('seeders/user-management/index.js') ||
  process.argv[1].endsWith('seeders\\user-management\\index.js')
);

if (isMainModule) {
  seed()
    .then(() => {
      console.log('\n✨ Seeding process completed!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\n💥 Seeding process failed:', error);
      process.exit(1);
    });
}

export default seed;

