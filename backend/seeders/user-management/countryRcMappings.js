import GdRegionCenter from '../../modules/user-management/models/masters/GdRegionCenter.js';
import GdCountry from '../../modules/user-management/models/masters/GdCountry.js';
import CountryRcMapping from '../../modules/user-management/models/CountryRcMapping.js';
import { countries } from './countries.js';

export async function seedCountryRcMappings() {
  console.log('🌱 Seeding country-region center mappings...');

  const rcCache = {};
  for (const c of countries) {
    try {
      if (!rcCache[c.region]) {
        rcCache[c.region] = await GdRegionCenter.findByCode(c.region);
        if (!rcCache[c.region]) {
          console.error(`  ❌ Region center ${c.region} not found, skipping countries in this region`);
          continue;
        }
      }

      const rc = rcCache[c.region];
      const country = await GdCountry.findByCode(c.country_code);
      if (!country) {
        console.error(`  ❌ Country ${c.country_code} not found, skipping...`);
        continue;
      }

      const existing = await CountryRcMapping.findByCountry(country.country_id);
      if (existing) {
        console.log(`  ⏭️  Mapping for ${c.country_name} already exists, skipping...`);
        continue;
      }

      await CountryRcMapping.create({
        rc_id: rc.regioncenter_id,
        country_id: country.country_id,
        created_by: 1,
      });
      console.log(`  ✅ Mapped ${c.country_name} → ${c.region}`);
    } catch (error) {
      console.error(`  ❌ Error mapping ${c.country_name}:`, error.message);
    }
  }

  console.log('✅ Country-region center mappings seeding completed!\n');
}

export default seedCountryRcMappings;
