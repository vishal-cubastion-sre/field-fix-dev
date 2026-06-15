import React from 'react';
import { Navigate } from 'react-router-dom';
import { authEntryRoute } from '../../../lib/authEntry';
import { useAuth } from '../../../context/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredPermission?: string;
  /** If set, access is granted when any listed module passes `requiredLevel`. */
  requiredPermissions?: string[];
  requiredLevel?: 'read_only' | 'full';
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ 
  children, 
  requiredPermission,
  requiredPermissions,
  requiredLevel = 'read_only' 
}) => {
  const { isAuthenticated, loading, hasPermission } = useAuth();

  if (loading) return null;

  if (!isAuthenticated) {
    return <Navigate to={authEntryRoute()} replace />;
  }

  if (requiredPermissions?.length) {
    const allowed = requiredPermissions.some((key) => hasPermission(key, requiredLevel));
    if (!allowed) {
      return <Navigate to="/" replace />;
    }
  } else if (requiredPermission && !hasPermission(requiredPermission, requiredLevel)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;

