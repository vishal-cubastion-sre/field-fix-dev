/**
 * Desktop shell (persistent nav sidebar + main content offset) activates at Tailwind `xl`
 * (min-width 1280px). Below this, the sidebar is off-canvas / drawer (see AppShell, Sidebar).
 *
 * High-DPI verification (150% Windows display scaling + browser zoom 90–110%):
 * - In DevTools console: `innerWidth`, `devicePixelRatio`,
 *   `matchMedia('(min-width: 1280px)').matches`
 * - If layout looks wrong, note which band you are in: below 1280px (drawer) vs 1280px+ (sidebar).
 * - Worst-case surfaces to spot-check: global Header, Universal Search, wide data tables.
 */
export const DESKTOP_SHELL_MIN_WIDTH_PX = 1280;
