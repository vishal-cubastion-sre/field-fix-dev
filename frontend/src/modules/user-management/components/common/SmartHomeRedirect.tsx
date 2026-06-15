import React, { useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../../../context/AuthContext';
import { ANY_DASHBOARD_PERMISSIONS } from '../../../../app/lib/dashboardPermissions';

/**
 * Ordered list of top-level routes with the permission keys that grant access.
 * Mirrors the sidebar order so users land on the first visible item.
 * A route is accessible when the user has read_only permission for ANY of its listed keys.
 */
const TOP_LEVEL_ROUTES: { path: string; permissions: string[] }[] = [
  { path: '/universal-search', permissions: ['UNIVERSAL_SEARCH'] },
  { path: '/dashboard', permissions: [...ANY_DASHBOARD_PERMISSIONS] },
  { path: '/field-fixes', permissions: ['FIELD_FIX', 'CREATE_NEW_FIELD_FIX', 'SAVED_FIELD_FIX', 'PENDING_FOR_APPROVAL', 'RETURNED_FIELD_FIX', 'ARCHIVED_FIELD_FIX', 'RELEASED_FIELD_FIX', 'NEW_FIELD_FIX_FROM_CSHQ', 'ON_HOLD_FIELD_FIX', 'READY_TO_RELEASE', 'RELEASED_FIELD_FIX_TO_GD', 'FIELD_FIX_LIMITED_TO_RC', 'NEW_FIELD_FIX_FROM_QM'] },
  { path: '/field-fix-progress', permissions: ['FIELD_FIX_PROGRESS_UPDATE', 'FIELD_FIX_PROGRESS_UPDATE_RC', 'FALCON_UPDATES', 'ON_HOLD_FIELD_FIX_PROGRESS', 'ARCHIVED_FIELD_FIX_PROGRESS'] },
  { path: '/master-model', permissions: ['MANAGE_MASTERS', 'CONFIG_GROUP', 'CONFIG_VALUES', 'API_LOGS', 'DATA_MIGRATION', 'EMAIL_CONFIGURATIONS'] },
  { path: '/mapping', permissions: ['COUNTRY_MAPPING', 'GENERAL_DISTRIBUTORS'] },
  { path: '/code-generation', permissions: ['CODE_GENERATION_MAIN'] },
  { path: '/user-management', permissions: ['MANAGE_USERS', 'MANAGE_ROLES', 'DEACTIVATED_USERS'] },
  { path: '/reports-gallery', permissions: ['REPORTS_GALLERY_MAIN'] },
];

/**
 * Redirects authenticated users to the first top-level route they have access to.
 * Used as the index route in App.tsx and as the login landing target.
 * Falls back to a styled "No Access" page if the user has no accessible routes.
 */
const SmartHomeRedirect: React.FC = () => {
  const { hasPermission } = useAuth();

  const firstAccessiblePath = useMemo(() => {
    for (const route of TOP_LEVEL_ROUTES) {
      const canAccess = route.permissions.some(key => hasPermission(key, 'read_only'));
      if (canAccess) return route.path;
    }
    return null;
  }, [hasPermission]);

  if (firstAccessiblePath) {
    return <Navigate to={firstAccessiblePath} replace />;
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100vh',
      gap: '16px',
      color: '#374151',
      fontFamily: 'inherit',
    }}>
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="32" cy="32" r="30" stroke="#D1D5DB" strokeWidth="2" fill="none" />
        <path d="M32 20V34" stroke="#9CA3AF" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="32" cy="42" r="1.5" fill="#9CA3AF" />
      </svg>
      <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 600 }}>No Access</h2>
      <p style={{ margin: 0, fontSize: '14px', color: '#6B7280', textAlign: 'center', maxWidth: '320px' }}>
        Your account does not have permission to access any section of this application.
        Please contact your administrator.
      </p>
    </div>
  );
};

export default SmartHomeRedirect;
