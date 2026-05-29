import React, { useMemo, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSidebar } from '../../context/SidebarContext';
import { cn } from './ui/utils';

interface MenuItem {
  nameKey: string;
  path: string;
  iconSvg: React.ReactNode;
  accessObjectName: string;
}

export function Sidebar() {
  const { t } = useTranslation();
  const location = useLocation();
  const { hasPermission, user } = useAuth();
  const { isCollapsed, toggleSidebar, isMobileOpen, closeMobileSidebar } = useSidebar();
  const ospreyLogo = `${import.meta.env.BASE_URL}images/osprey_logo.png`;

  const isAdmin = user?.roles?.some((role: { code?: string }) => role.code === 'ADMIN');

  const allMenuItems: MenuItem[] = useMemo(
    () => [
      {
        nameKey: 'dashboard',
        path: '/dashboard',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="3" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="11" y="3" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="3" y="11" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="11" y="11" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>
        ),
        accessObjectName: 'DASHBOARD',
      },
      {
        nameKey: 'universalSearch',
        path: '/universal-search',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M13 13L17 17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ),
        accessObjectName: 'UNIVERSAL_SEARCH',
      },
      {
        nameKey: 'masterModel',
        path: '/master-model',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="3" width="14" height="14" rx="2" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M3 8H17M8 3V17" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        ),
        accessObjectName: 'MASTER_MODEL',
      },
      {
        nameKey: 'mapping',
        path: '/mapping',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M1 6L10 1L19 6V14L10 19L1 14V6Z" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M10 1V19" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        ),
        accessObjectName: 'MAPPING',
      },
      {
        nameKey: 'fieldFix',
        path: '/field-fixes',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M14 2L18 6L10 14L6 10L14 2Z" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M6 10L2 14L6 18L10 14" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>
        ),
        accessObjectName: 'FIELD_FIX',
      },
      {
        nameKey: 'fieldFixProgress',
        path: '/field-fix-progress',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M2 10L6 14L18 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M10 2L18 10L14 14L6 6L10 2Z" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>
        ),
        accessObjectName: 'FIELD_FIX_PROGRESS',
      },
      {
        nameKey: 'codeGeneration',
        path: '/code-generation',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 4H16V16H4V4Z" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M7 7H13M7 10H13M7 13H10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ),
        accessObjectName: 'CODE_GENERATION',
      },
      {
        nameKey: 'notifications',
        path: '/notifications',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path
              d="M10 2C7.24 2 5 4.24 5 7V11L3 13V14H17V13L15 11V7C15 4.24 12.76 2 10 2Z"
              stroke="currentColor"
              strokeWidth="1.5"
              fill="none"
            />
            <path d="M8 15C8 16.1 8.9 17 10 17C11.1 17 12 16.1 12 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ),
        accessObjectName: 'NOTIFICATIONS',
      },
      {
        nameKey: 'userManagement',
        path: '/user-management',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="7" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <circle cx="13" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <path d="M2 18C2 14 4.5 12 7 12C9.5 12 12 14 12 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M8 18C8 15 9.5 13 12 13C14.5 13 16 15 16 18" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        ),
        accessObjectName: 'USER_MANAGEMENT',
      },
      {
        nameKey: 'apiRegistry',
        path: '/user-management/api-registry',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 10L10 3L17 10M10 3V17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ),
        accessObjectName: 'MANAGE_ROLES',
      },
      {
        nameKey: 'reportsGallery',
        path: '/reports-gallery',
        iconSvg: (
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="3" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="11" y="3" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="3" y="11" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
            <rect x="11" y="11" width="6" height="6" stroke="currentColor" strokeWidth="1.5" fill="none" />
          </svg>
        ),
        accessObjectName: 'REPORTS_GALLERY',
      },
    ],
    [],
  );

  const parentChildMap = useMemo(
    () =>
      ({
        MASTER_MODEL: ['CONFIG_GROUP', 'CONFIG_VALUES', 'MANAGE_MASTERS', 'API_LOGS', 'DATA_MIGRATION', 'EMAIL_CONFIGURATIONS'],
        MAPPING: ['COUNTRY_MAPPING', 'GENERAL_DISTRIBUTORS'],
        FIELD_FIX: [
          'CREATE_NEW_FIELD_FIX',
          'SAVED_FIELD_FIX',
          'PENDING_FOR_APPROVAL',
          'RETURNED_FIELD_FIX',
          'ARCHIVED_FIELD_FIX',
          'RELEASED_FIELD_FIX',
          'NEW_FIELD_FIX_FROM_CSHQ',
          'ON_HOLD_FIELD_FIX',
          'READY_TO_RELEASE',
          'RELEASED_FIELD_FIX_TO_GD',
          'FIELD_FIX_LIMITED_TO_RC',
          'NEW_FIELD_FIX_FROM_QM',
        ],
        FIELD_FIX_PROGRESS: [
          'FIELD_FIX_PROGRESS_UPDATE',
          'FIELD_FIX_PROGRESS_UPDATE_RC',
          'FALCON_UPDATES',
          'ON_HOLD_FIELD_FIX_PROGRESS',
          'ARCHIVED_FIELD_FIX_PROGRESS',
        ],
        DASHBOARD: [
          'DASHBOARD_HOME',
          'DASHBOARD_QM',
          'DASHBOARD_CS',
          'DASHBOARD_RC',
          'DASHBOARD_GD',
          'DASHBOARD_ADMIN',
        ],
        CODE_GENERATION: ['CODE_GENERATION_MAIN'],
        REPORTS_GALLERY: ['REPORTS_GALLERY_MAIN'],
        NOTIFICATIONS: ['NOTIFICATION_CREATE', 'NOTIFICATION_CS', 'NOTIFICATION_RC', 'NOTIFICATION_GD'],
        USER_MANAGEMENT: ['MANAGE_USERS', 'MANAGE_ROLES', 'DEACTIVATED_USERS'],
      }) as Record<string, string[]>,
    [],
  );

  const shouldShowParent = useCallback(
    (parentKey: string) => {
      const childModules = parentChildMap[parentKey];
      if (!childModules) {
        return hasPermission(parentKey, 'read_only');
      }
      return childModules.some((childKey) => hasPermission(childKey, 'read_only'));
    },
    [parentChildMap, hasPermission],
  );

  const menuItems = useMemo(() => {
    return allMenuItems
      .map((item) => {
        if (item.accessObjectName === 'MANAGE_ROLES' && item.nameKey === 'apiRegistry') {
          if (!isAdmin) return null;
          return item;
        }
        if (parentChildMap[item.accessObjectName]) {
          if (!shouldShowParent(item.accessObjectName)) return null;
          return item;
        }
        if (!hasPermission(item.accessObjectName, 'read_only')) return null;
        return item;
      })
      .filter((item): item is MenuItem => item !== null);
  }, [hasPermission, isAdmin, parentChildMap, shouldShowParent, allMenuItems]);

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(`${path}/`);

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-[999] bg-black/40 transition-opacity duration-200 xl:hidden"
          onClick={closeMobileSidebar}
          aria-hidden="true"
        />
      )}
      <div
        className={cn(
          'fixed left-0 top-0 z-[1000] flex h-screen flex-col overflow-y-auto border-r border-border bg-card text-[#1f2937] shadow-[2px_0_8px_rgba(0,0,0,0.05)] transition-[width,transform] duration-300 ease-out [scrollbar-width:none] xl:translate-x-0',
          isCollapsed ? 'w-20' : 'w-[294px]',
          isMobileOpen ? 'max-xl:translate-x-0' : 'max-xl:-translate-x-full',
          isMobileOpen && isCollapsed && 'max-xl:w-[294px]',
        )}
      >
        <div
          className={cn(
            'flex min-h-[60px] items-center justify-between gap-3 bg-card p-6',
            isCollapsed && 'px-4',
          )}
        >
          <div
            className={cn(
              'flex min-w-0 flex-1 items-center gap-3 overflow-hidden',
              isCollapsed && 'flex-none justify-center',
            )}
          >
            <img
              src={ospreyLogo}
              alt="Osprey logo"
              className={cn(
                'h-10 w-auto shrink-0 object-contain',
                isCollapsed && 'hidden',
              )}
            />
          </div>
          <button
            type="button"
            className={cn(
              'relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-md border-0 bg-card text-[#1f2937] transition-colors hover:bg-muted hover:text-foreground',
              isMobileOpen &&
                'max-xl:h-11 max-xl:w-11 max-xl:border max-xl:border-border max-xl:bg-muted',
            )}
            onClick={isMobileOpen ? closeMobileSidebar : toggleSidebar}
            aria-label={
              isMobileOpen
                ? t('sidebar.closeMenu')
                : isCollapsed
                  ? t('sidebar.expandSidebar')
                  : t('sidebar.collapseSidebar')
            }
          >
            {isMobileOpen ? (
              <X size={24} />
            ) : isCollapsed ? (
              <PanelLeftOpen size={20} />
            ) : (
              <PanelLeftClose size={20} />
            )}
          </button>
        </div>

        <nav className="flex-1 py-6">
          {menuItems.map((item) => {
            const active = isActive(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  'relative mx-2 mb-2 flex cursor-pointer select-none items-center rounded-lg py-[9px] pl-5 pr-5 text-sm font-medium no-underline transition-all',
                  active
                    ? 'border-l-2 border-primary bg-accent font-semibold text-primary [&_.menu-icon-slot]:text-primary hover:bg-accent hover:text-primary'
                    : 'text-[#374151] hover:bg-muted hover:text-foreground',
                  isCollapsed && 'mx-2 justify-center px-2 py-2',
                )}
                title={isCollapsed ? t(`nav.${item.nameKey}`) : ''}
                onClick={closeMobileSidebar}
              >
                <span
                  className={cn(
                    'menu-icon-slot flex h-5 w-5 shrink-0 items-center justify-center text-xl text-inherit [&_svg]:h-5 [&_svg]:w-5 [&_svg]:stroke-current',
                    !isCollapsed && 'mr-3.5',
                  )}
                >
                  {item.iconSvg}
                </span>
                <span
                  className={cn(
                    'flex-1 overflow-hidden whitespace-nowrap tracking-wide transition-[opacity,width] duration-300',
                    isCollapsed && 'w-0 opacity-0',
                  )}
                >
                  {t(`nav.${item.nameKey}`)}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
