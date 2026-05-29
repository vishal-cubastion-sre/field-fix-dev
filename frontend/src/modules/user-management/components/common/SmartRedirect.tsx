import React, { useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../../../context/AuthContext';

interface Tab {
  key: string;
  accessObjectName: string;
}

interface SmartRedirectProps {
  basePath: string;
  tabs: Tab[];
}

/**
 * SmartRedirect component that redirects to the first available tab
 * based on user permissions instead of hardcoding a specific tab
 */
const SmartRedirect: React.FC<SmartRedirectProps> = ({ basePath, tabs }) => {
  const { hasPermission } = useAuth();

  // Find the first tab the user has permission for
  const firstAvailableTab = useMemo(() => {
    for (const tab of tabs) {
      if (hasPermission(tab.accessObjectName, 'read_only')) {
        return tab.key;
      }
    }
    return null;
  }, [tabs, hasPermission]);

  if (!firstAvailableTab) {
    return <Navigate to="/" replace />;
  }

  // Redirect to the first available tab
  return <Navigate to={`${basePath}/${firstAvailableTab}`} replace />;
};

export default SmartRedirect;

