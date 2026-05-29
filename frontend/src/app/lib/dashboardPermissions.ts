/** Module keys and routes for role-specific dashboards (Manage Roles → Dashboard). */

export const DASHBOARD_ROUTE_ACCESS: { path: string; permission: string }[] = [
  { path: '/dashboard/admin', permission: 'DASHBOARD_ADMIN' },
  { path: '/dashboard/qm', permission: 'DASHBOARD_QM' },
  { path: '/dashboard/cs', permission: 'DASHBOARD_CS' },
  { path: '/dashboard/ro', permission: 'DASHBOARD_RC' },
  { path: '/dashboard/gd', permission: 'DASHBOARD_GD' },
];

/** Any of these grants access to the `/dashboard` entry (redirects to a concrete screen). */
export const ANY_DASHBOARD_PERMISSIONS = [
  ...DASHBOARD_ROUTE_ACCESS.map((r) => r.permission),
  'DASHBOARD_HOME',
];

export function resolveDashboardLandingPath(
  hasPermission: (moduleKey: string, requiredLevel?: string) => boolean
): string {
  for (const { path, permission } of DASHBOARD_ROUTE_ACCESS) {
    if (hasPermission(permission, 'read_only')) return path;
  }
  if (hasPermission('DASHBOARD_HOME', 'read_only')) return '/dashboard/legacy';
  return '/dashboard/qm';
}
