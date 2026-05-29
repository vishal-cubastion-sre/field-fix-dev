import GdRegionCenter from '../../modules/user-management/models/masters/GdRegionCenter.js';

/** Region centers = RC scope for users + CS “release to RC” (Region_Vs_Country_Mapping.xlsx). */
const regionCenters = [
  { regioncenter_code: 'APAC', regioncenter_name: 'Asia Pacific' },
  { regioncenter_code: 'AME', regioncenter_name: 'Americas' },
  { regioncenter_code: 'DOM', regioncenter_name: 'Domestic Market (Japan)' },
  { regioncenter_code: 'EU', regioncenter_name: 'Europe' },
  { regioncenter_code: 'MEA', regioncenter_name: 'Middle East Africa' },
  { regioncenter_code: 'RIZON', regioncenter_name: 'RIZON' },
];

export async function seedRegionCenters() {
  console.log('🌱 Seeding region centers...');

  for (const rc of regionCenters) {
    try {
      const existing = await GdRegionCenter.findByCode(rc.regioncenter_code);
      if (existing) {
        console.log(`  ⏭️  Region center ${rc.regioncenter_code} already exists, skipping...`);
        continue;
      }
      await GdRegionCenter.create({ ...rc, created_by: 1 });
      console.log(`  ✅ Created region center: ${rc.regioncenter_name} (${rc.regioncenter_code})`);
    } catch (error) {
      console.error(`  ❌ Error creating region center ${rc.regioncenter_code}:`, error.message);
    }
  }

  console.log('✅ Region centers seeding completed!\n');
}

export default seedRegionCenters;
