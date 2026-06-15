import GdCountry from '../../modules/user-management/models/masters/GdCountry.js';

/**
 * Region ↔ country per Region_Vs_Country_Mapping.xlsx.
 * `region` matches gd_regioncenter.regioncenter_code (AME, APAC, EU, MEA, DOM, RIZON).
 */
/** Full Region_Vs_Country_Mapping sheet — shared with field-fix `countries` repair. */
export const COUNTRY_REGION_SHEET = [
  // --- Americas (AME) ---
  { country_code: 'AI', country_name: 'Anguilla', region: 'AME' },
  { country_code: 'AG', country_name: 'Antigua and Barbuda', region: 'AME' },
  { country_code: 'AW', country_name: 'Aruba', region: 'AME' },
  { country_code: 'BS', country_name: 'Bahamas', region: 'AME' },
  { country_code: 'BB', country_name: 'Barbados', region: 'AME' },
  { country_code: 'BZ', country_name: 'Belize', region: 'AME' },
  { country_code: 'BM', country_name: 'Bermuda', region: 'AME' },
  { country_code: 'BO', country_name: 'Bolivia', region: 'AME' },
  { country_code: 'VG', country_name: 'British Virgin Islands', region: 'AME' },
  { country_code: 'CA', country_name: 'Canada', region: 'AME' },
  { country_code: 'CL', country_name: 'Chile', region: 'AME' },
  { country_code: 'CO', country_name: 'Colombia', region: 'AME' },
  { country_code: 'CR', country_name: 'Costa Rica', region: 'AME' },
  { country_code: 'CU', country_name: 'Cuba', region: 'AME' },
  { country_code: 'DM', country_name: 'Dominica', region: 'AME' },
  { country_code: 'DO', country_name: 'Dominican Republic', region: 'AME' },
  { country_code: 'EC', country_name: 'Ecuador', region: 'AME' },
  { country_code: 'SV', country_name: 'El Salvador', region: 'AME' },
  { country_code: 'KY', country_name: 'Grand Cayman', region: 'AME' },
  { country_code: 'GD', country_name: 'Grenada', region: 'AME' },
  { country_code: 'GT', country_name: 'Guatemala', region: 'AME' },
  { country_code: 'GY', country_name: 'Guyana', region: 'AME' },
  { country_code: 'HT', country_name: 'Haiti', region: 'AME' },
  { country_code: 'HN', country_name: 'Honduras', region: 'AME' },
  { country_code: 'JM', country_name: 'Jamaica', region: 'AME' },
  { country_code: 'MX', country_name: 'Mexico', region: 'AME' },
  { country_code: 'MS', country_name: 'Montserrat', region: 'AME' },
  { country_code: 'NI', country_name: 'Nicaragua', region: 'AME' },
  { country_code: 'PA', country_name: 'Panama', region: 'AME' },
  { country_code: 'PY', country_name: 'Paraguay', region: 'AME' },
  { country_code: 'PE', country_name: 'Peru', region: 'AME' },
  { country_code: 'PR', country_name: 'Puerto Rico', region: 'AME' },
  { country_code: 'KN', country_name: 'Saint Kitts & Nevis', region: 'AME' },
  { country_code: 'LC', country_name: 'Saint Lucia', region: 'AME' },
  { country_code: 'VC', country_name: 'Saint Vincent & Grenadines', region: 'AME' },
  { country_code: 'SR', country_name: 'Suriname', region: 'AME' },
  { country_code: 'TT', country_name: 'Trinidad and Tobago', region: 'AME' },
  { country_code: 'TC', country_name: 'Turks and Caicos Islands', region: 'AME' },
  { country_code: 'US', country_name: 'USA', region: 'AME' },
  { country_code: 'UY', country_name: 'Uruguay', region: 'AME' },
  { country_code: 'VE', country_name: 'Venezuela', region: 'AME' },

  // --- Asia Pacific (APAC) ---
  { country_code: 'AU', country_name: 'Australia', region: 'APAC' },
  { country_code: 'BD', country_name: 'Bangladesh', region: 'APAC' },
  { country_code: 'BT', country_name: 'Bhutan', region: 'APAC' },
  { country_code: 'BN', country_name: 'Brunei', region: 'APAC' },
  { country_code: 'KH', country_name: 'Cambodia', region: 'APAC' },
  { country_code: 'CN', country_name: 'China', region: 'APAC' },
  { country_code: 'TL', country_name: 'East Timor', region: 'APAC' },
  { country_code: 'FJ', country_name: 'Fiji', region: 'APAC' },
  { country_code: 'HK', country_name: 'Hong Kong', region: 'APAC' },
  { country_code: 'ID', country_name: 'Indonesia', region: 'APAC' },
  { country_code: 'LA', country_name: 'Laos (Whitespot)', region: 'APAC' },
  { country_code: 'MO', country_name: 'Macau', region: 'APAC' },
  { country_code: 'MY', country_name: 'Malaysia', region: 'APAC' },
  { country_code: 'MN', country_name: 'Mongolia', region: 'APAC' },
  { country_code: 'MM', country_name: 'Myanmar', region: 'APAC' },
  { country_code: 'NZ', country_name: 'New Zealand', region: 'APAC' },
  { country_code: 'PG', country_name: 'Papua New Guinea', region: 'APAC' },
  { country_code: 'PH', country_name: 'Philippines', region: 'APAC' },
  { country_code: 'WS', country_name: 'Samoa', region: 'APAC' },
  { country_code: 'SG', country_name: 'Singapore', region: 'APAC' },
  { country_code: 'LK', country_name: 'Sri Lanka', region: 'APAC' },
  { country_code: 'MV', country_name: 'Srilanka Maldives', region: 'APAC' },
  { country_code: 'TW', country_name: 'Taiwan', region: 'APAC' },
  { country_code: 'TH', country_name: 'Thailand', region: 'APAC' },
  { country_code: 'VU', country_name: 'Vanuatu', region: 'APAC' },
  { country_code: 'VN', country_name: 'Vietnam', region: 'APAC' },

  // --- Domestic Market Japan (DOM) ---
  { country_code: 'JP', country_name: 'Japan', region: 'DOM' },

  // --- Europe (EU) ---
  { country_code: 'AL', country_name: 'Albania', region: 'EU' },
  { country_code: 'AD', country_name: 'Andorra', region: 'EU' },
  { country_code: 'AM', country_name: 'Armenia', region: 'EU' },
  { country_code: 'AT', country_name: 'Austria', region: 'EU' },
  { country_code: 'AZ', country_name: 'Azerbaijan', region: 'EU' },
  { country_code: 'BE', country_name: 'Belgium', region: 'EU' },
  { country_code: 'BA', country_name: 'Bosnia & Herzegovina', region: 'EU' },
  { country_code: 'BG', country_name: 'Bulgaria', region: 'EU' },
  { country_code: 'HR', country_name: 'Croatia', region: 'EU' },
  { country_code: 'CY', country_name: 'Cyprus', region: 'EU' },
  { country_code: 'CZ', country_name: 'Czech Republic', region: 'EU' },
  { country_code: 'DK', country_name: 'Denmark', region: 'EU' },
  { country_code: 'EE', country_name: 'Estonia', region: 'EU' },
  { country_code: 'FI', country_name: 'Finland', region: 'EU' },
  { country_code: 'FR', country_name: 'France', region: 'EU' },
  { country_code: 'GE', country_name: 'Georgia', region: 'EU' },
  { country_code: 'DE', country_name: 'Germany', region: 'EU' },
  { country_code: 'GI', country_name: 'Gibraltar', region: 'EU' },
  { country_code: 'GR', country_name: 'Greece', region: 'EU' },
  { country_code: 'HU', country_name: 'Hungary', region: 'EU' },
  { country_code: 'IE', country_name: 'Ireland', region: 'EU' },
  { country_code: 'IL', country_name: 'Israel', region: 'EU' },
  { country_code: 'IT', country_name: 'Italy', region: 'EU' },
  { country_code: 'KZ', country_name: 'Kazakhstan', region: 'EU' },
  { country_code: 'XK', country_name: 'Kosovo', region: 'EU' },
  { country_code: 'LV', country_name: 'Latvia', region: 'EU' },
  { country_code: 'LI', country_name: 'Liechtenstein', region: 'EU' },
  { country_code: 'LT', country_name: 'Lithuania', region: 'EU' },
  { country_code: 'LU', country_name: 'Luxembourg', region: 'EU' },
  { country_code: 'MT', country_name: 'Malta', region: 'EU' },
  { country_code: 'MC', country_name: 'Monaco', region: 'EU' },
  { country_code: 'ME', country_name: 'Montenegro', region: 'EU' },
  { country_code: 'NL', country_name: 'Netherlands', region: 'EU' },
  { country_code: 'MK', country_name: 'North Macedonia', region: 'EU' },
  { country_code: 'NO', country_name: 'Norway', region: 'EU' },
  { country_code: 'PL', country_name: 'Poland', region: 'EU' },
  { country_code: 'PT', country_name: 'Portugal', region: 'EU' },
  { country_code: 'RO', country_name: 'Romania', region: 'EU' },
  { country_code: 'RU', country_name: 'Russia (Whitespot)', region: 'EU' },
  { country_code: 'SM', country_name: 'San Marino', region: 'EU' },
  { country_code: 'RS', country_name: 'Serbia', region: 'EU' },
  { country_code: 'SK', country_name: 'Slovakia (Slovak Republic)', region: 'EU' },
  { country_code: 'SI', country_name: 'Slovenia', region: 'EU' },
  { country_code: 'ES', country_name: 'Spain', region: 'EU' },
  { country_code: 'SE', country_name: 'Sweden', region: 'EU' },
  { country_code: 'CH', country_name: 'Switzerland', region: 'EU' },
  { country_code: 'TR', country_name: 'Turkey', region: 'EU' },
  { country_code: 'GB', country_name: 'United Kingdom', region: 'EU' },
  { country_code: 'VA', country_name: 'Vatican', region: 'EU' },

  // --- Middle East Africa (MEA) ---
  { country_code: 'DZ', country_name: 'Algeria', region: 'MEA' },
  { country_code: 'AO', country_name: 'Angola', region: 'MEA' },
  { country_code: 'BH', country_name: 'Bahrain', region: 'MEA' },
  { country_code: 'BJ', country_name: 'Benin', region: 'MEA' },
  { country_code: 'BW', country_name: 'Botswana', region: 'MEA' },
  { country_code: 'CM', country_name: 'Cameroon', region: 'MEA' },
  { country_code: 'TD', country_name: 'Chad', region: 'MEA' },
  { country_code: 'CG', country_name: 'Congo Republic of Congo', region: 'MEA' },
  { country_code: 'CI', country_name: "Cote d'Ivoire", region: 'MEA' },
  { country_code: 'CD', country_name: 'Democratic Republic of Congo', region: 'MEA' },
  { country_code: 'DJ', country_name: 'Djibouti', region: 'MEA' },
  { country_code: 'EG', country_name: 'Egypt', region: 'MEA' },
  { country_code: 'ER', country_name: 'Eritrea', region: 'MEA' },
  { country_code: 'ET', country_name: 'Ethiopia', region: 'MEA' },
  { country_code: 'GA', country_name: 'Gabon', region: 'MEA' },
  { country_code: 'GH', country_name: 'Ghana', region: 'MEA' },
  { country_code: 'GN', country_name: 'Guinea', region: 'MEA' },
  { country_code: 'IR', country_name: 'Iran', region: 'MEA' },
  { country_code: 'IQ', country_name: 'Iraq', region: 'MEA' },
  { country_code: 'JO', country_name: 'Jordan', region: 'MEA' },
  { country_code: 'KE', country_name: 'Kenya', region: 'MEA' },
  { country_code: 'KW', country_name: 'Kuwait', region: 'MEA' },
  { country_code: 'LB', country_name: 'Lebanon', region: 'MEA' },
  { country_code: 'LS', country_name: 'Lesotho', region: 'MEA' },
  { country_code: 'LR', country_name: 'Liberia (Whitespot)', region: 'MEA' },
  { country_code: 'MG', country_name: 'Madagascar', region: 'MEA' },
  { country_code: 'MW', country_name: 'Malawi', region: 'MEA' },
  { country_code: 'ML', country_name: 'Mali', region: 'MEA' },
  { country_code: 'MU', country_name: 'Mauritius', region: 'MEA' },
  { country_code: 'MA', country_name: 'Morocco', region: 'MEA' },
  { country_code: 'MZ', country_name: 'Mozambique', region: 'MEA' },
  { country_code: 'NA', country_name: 'Namibia', region: 'MEA' },
  { country_code: 'NE', country_name: 'Niger', region: 'MEA' },
  { country_code: 'NG', country_name: 'Nigeria', region: 'MEA' },
  { country_code: 'OM', country_name: 'Oman', region: 'MEA' },
  { country_code: 'PK', country_name: 'Pakistan', region: 'MEA' },
  { country_code: 'QA', country_name: 'Qatar', region: 'MEA' },
  { country_code: 'RW', country_name: 'Rwanda', region: 'MEA' },
  { country_code: 'ST', country_name: 'Sao Tome & Principe', region: 'MEA' },
  { country_code: 'SA', country_name: 'Saudi Arabia', region: 'MEA' },
  { country_code: 'SN', country_name: 'Senegal', region: 'MEA' },
  { country_code: 'SC', country_name: 'Seychelles', region: 'MEA' },
  { country_code: 'SL', country_name: 'Sierra Leone', region: 'MEA' },
  { country_code: 'ZA', country_name: 'South Africa', region: 'MEA' },
  { country_code: 'SS', country_name: 'South Sudan', region: 'MEA' },
  { country_code: 'SD', country_name: 'Sudan', region: 'MEA' },
  { country_code: 'SZ', country_name: 'Swaziland', region: 'MEA' },
  { country_code: 'TZ', country_name: 'Tanzania', region: 'MEA' },
  { country_code: 'TG', country_name: 'Togo', region: 'MEA' },
  { country_code: 'AE', country_name: 'U.A.E.', region: 'MEA' },
  { country_code: 'UG', country_name: 'Uganda', region: 'MEA' },
  { country_code: 'YE', country_name: 'Yemen', region: 'MEA' },
  { country_code: 'ZM', country_name: 'Zambia', region: 'MEA' },
  { country_code: 'ZW', country_name: 'Zimbabwe', region: 'MEA' },

  // --- RIZON ---
  { country_code: 'RZN_CA', country_name: 'RIZON (Canada)', region: 'RIZON' },
  { country_code: 'RZN_US', country_name: 'RIZON (US)', region: 'RIZON' },

  // --- Synthetic (legacy / WSC; not on regional sheet) ---
  { country_code: 'MTEA', country_name: 'MTEA', region: 'AME' },
  { country_code: 'MFTA', country_name: 'MFTA', region: 'AME' },
];

const countries = COUNTRY_REGION_SHEET;

export { countries };

export async function seedCountries() {
  console.log('🌱 Seeding countries...');

  for (const c of countries) {
    try {
      const existing = await GdCountry.findByCode(c.country_code);
      if (existing) {
        console.log(`  ⏭️  Country ${c.country_code} (${c.country_name}) already exists, skipping...`);
        continue;
      }
      await GdCountry.create({
        country_code: c.country_code,
        country_name: c.country_name,
        created_by: 1,
      });
      console.log(`  ✅ Created country: ${c.country_name} (${c.country_code})`);
    } catch (error) {
      console.error(`  ❌ Error creating country ${c.country_code}:`, error.message);
    }
  }

  console.log('✅ Countries seeding completed!\n');
}

export default seedCountries;