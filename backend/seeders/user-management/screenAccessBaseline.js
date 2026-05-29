import seedApiRegistry from './apiRegistry.js';
import seedRolePermissions from './rolePermissions.js';
import { hasSeedFlag, setSeedFlag } from './seedFlags.js';

export const SCREEN_ACCESS_BASELINE_FLAG = 'screen_access_baseline_v1';

/**
 * Sync API registry on every seed run so newly added routes are registered.
 * Keep the role-permission baseline behind a one-time flag.
 */
export async function runScreenAccessBaselineOnce() {
  await seedApiRegistry();

  if (await hasSeedFlag(SCREEN_ACCESS_BASELINE_FLAG)) {
    console.log(
      '⏭️  Screen access baseline already applied (skipping role permissions seed).'
    );
    console.log(
      `   To re-run: DELETE FROM app_seed_flags WHERE flag_key = '${SCREEN_ACCESS_BASELINE_FLAG}';`
    );
    console.log('');
    return;
  }

  await seedRolePermissions();
  await setSeedFlag(SCREEN_ACCESS_BASELINE_FLAG);
}
