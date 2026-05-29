import { Navigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { resolveDashboardLandingPath } from '../../lib/dashboardPermissions';

/**
 * Sends the user from `/dashboard` to the first dashboard screen they are allowed to open.
 */
export function DashboardRedirect() {
  const { hasPermission } = useAuth();
  const target = resolveDashboardLandingPath(hasPermission);
  return <Navigate to={target} replace />;
}
