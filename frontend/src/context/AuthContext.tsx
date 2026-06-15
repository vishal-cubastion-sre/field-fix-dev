import React, { createContext, useState, useEffect, useContext, ReactNode } from 'react';
import i18n from '../i18n';
import { api } from '../lib/api';
import {
  authService,
  trySsoSession,
  type AuthSessionResult,
} from '../modules/user-management/services/authService';
import { authEntryBrowserPath, isSsoEnabled } from '../lib/authEntry';
import { hasPermission as checkPermission } from '../modules/user-management/utils/permissions';

const SUPPORTED_UI_LANG = ['en', 'de', 'es', 'it', 'fr'] as const;

interface User {
  id: number;
  name: string;
  email: string;
  language?: string;
  roles?: Array<{ id: number; name: string; code: string; description?: string; isSystemRole?: boolean }>;
  country?: string[];
  regions?: string[];
  /** Legacy single-region field on the `users` row (older accounts). */
  region?: string | null;
  [key: string]: any;
}

interface Permission {
  moduleKey: string;
  moduleName: string;
  access: 'FULL' | 'READ' | 'NONE';
}

interface AuthContextType {
  user: User | null;
  setUser: (user: User) => void;
  permissions: Permission[];
  selectedRole: string | null;
  setSelectedRole: (roleCode: string) => Promise<void>;
  /**
   * Switch the active RO/GD portal for users who hold both `RC_USER` and
   * `GD_USER` roles. Validates that `code` is one of the user's RO/GD
   * codes, persists to localStorage, and reloads role-scoped permissions.
   */
  switchSelectedRole: (roleCode: string) => Promise<void>;
  /**
   * True when the user holds at least one RO code (`RC_USER`/`RC`) AND at
   * least one GD code (`GD_USER`/`GD`). Drives the header portal switcher.
   */
  isMultiPortalUser: boolean;
  language: string;
  setLanguage: (lang: string) => void;
  isAuthenticated: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  hasPermission: (moduleKey: string, requiredLevel?: 'read_only' | 'full') => boolean;
  refreshPermissions: () => Promise<void>;
}

const RO_PORTAL_CODES = ['RC_USER', 'RC'] as const;
const GD_PORTAL_CODES = ['GD_USER', 'GD'] as const;
const SWITCHABLE_PORTAL_CODES: readonly string[] = [...RO_PORTAL_CODES, ...GD_PORTAL_CODES];

/**
 * Deterministic default RO/GD portal selection. Prefers RO over GD, and
 * the modern `_USER` codes over legacy short codes, so a multi-role user
 * always lands on the same portal on first login regardless of how the
 * backend orders the roles array.
 */
const ROLE_DEFAULT_PRIORITY: readonly string[] = ['RC_USER', 'RC', 'GD_USER', 'GD'];
function pickDefaultRoGdCode(roles: Array<{ code: string }>): string | null {
  for (const code of ROLE_DEFAULT_PRIORITY) {
    const hit = roles.find((r) => r.code === code);
    if (hit) return hit.code;
  }
  return roles[0]?.code ?? null;
}

function computeIsMultiPortalUser(roles: User['roles']): boolean {
  if (!Array.isArray(roles)) return false;
  const hasRo = roles.some((r) => RO_PORTAL_CODES.includes(r.code as (typeof RO_PORTAL_CODES)[number]));
  const hasGd = roles.some((r) => GD_PORTAL_CODES.includes(r.code as (typeof GD_PORTAL_CODES)[number]));
  return hasRo && hasGd;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [selectedRole, setSelectedRole] = useState<string | null>(null);
  const [language, setLanguage] = useState<string>('en');
  const [loading, setLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  const loadPermissions = async (roleCode: string | null = null) => {
    try {
      const perms = (await authService.getPermissions(roleCode)) as Permission[];
      setPermissions(perms);
      localStorage.setItem('permissions', JSON.stringify(perms));
    } catch (error) {
      console.error('Error loading permissions:', error);
      setPermissions([]);
      localStorage.removeItem('permissions');
    }
  };

  const applyBundledPermissions = (
    result: AuthSessionResult,
    roleCode: string | null
  ): boolean => {
    if (!result.permissions?.length) {
      return false;
    }
    const bundledRole = result.selectedRole ?? null;
    if (bundledRole !== roleCode) {
      return false;
    }
    setPermissions(result.permissions as Permission[]);
    localStorage.setItem('permissions', JSON.stringify(result.permissions));
    return true;
  };

  const persistAuthSession = async (result: AuthSessionResult) => {
    localStorage.setItem('token', result.token);
    localStorage.setItem('user', JSON.stringify(result.user));
    setUser(result.user);
    setIsAuthenticated(true);

    const userLanguage = result.user.language || 'en';
    const lng = SUPPORTED_UI_LANG.includes(userLanguage as (typeof SUPPORTED_UI_LANG)[number])
      ? userLanguage
      : 'en';
    setLanguage(lng);
    localStorage.setItem('language', lng);
    void i18n.changeLanguage(lng);

    if (result.user.roles) {
      const roGdRoles = result.user.roles.filter((r: any) =>
        SWITCHABLE_PORTAL_CODES.includes(r.code)
      );
      if (roGdRoles.length > 0) {
        const storedSelectedRole = localStorage.getItem('selectedRole');
        const defaultRole =
          storedSelectedRole && roGdRoles.some((r: any) => r.code === storedSelectedRole)
            ? storedSelectedRole
            : pickDefaultRoGdCode(roGdRoles) ?? roGdRoles[0].code;
        setSelectedRole(defaultRole);
        localStorage.setItem('selectedRole', defaultRole);
        if (!applyBundledPermissions(result, defaultRole)) {
          await loadPermissions(defaultRole);
        }
      } else if (!applyBundledPermissions(result, null)) {
        await loadPermissions();
      }
    } else if (!applyBundledPermissions(result, null)) {
      await loadPermissions();
    }
  };

  useEffect(() => {
    const bootstrapAuth = async () => {
      const token = localStorage.getItem('token');
      const storedUser = localStorage.getItem('user');
      const storedPermissions = localStorage.getItem('permissions');

      let hasCachedPermissions = false;
      if (storedPermissions) {
        try {
          setPermissions(JSON.parse(storedPermissions));
          hasCachedPermissions = true;
        } catch {
          localStorage.removeItem('permissions');
        }
      }

      if (token && storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          setUser(parsedUser);
          setIsAuthenticated(true);

          const userLanguage = parsedUser.language || localStorage.getItem('language') || 'en';
          const lng = SUPPORTED_UI_LANG.includes(userLanguage as (typeof SUPPORTED_UI_LANG)[number])
            ? userLanguage
            : 'en';
          setLanguage(lng);
          localStorage.setItem('language', lng);
          void i18n.changeLanguage(lng);

          let roleCode: string | null = null;
          if (parsedUser.roles) {
            const roGdRoles = parsedUser.roles.filter((r: any) =>
              SWITCHABLE_PORTAL_CODES.includes(r.code)
            );
            if (roGdRoles.length > 0) {
              const storedSelectedRole = localStorage.getItem('selectedRole');
              const defaultRole =
                storedSelectedRole && roGdRoles.some((r: any) => r.code === storedSelectedRole)
                  ? storedSelectedRole
                  : pickDefaultRoGdCode(roGdRoles) ?? roGdRoles[0].code;
              setSelectedRole(defaultRole);
              localStorage.setItem('selectedRole', defaultRole);
              roleCode = defaultRole;
            }
          }

          if (hasCachedPermissions) {
            // Unblock the UI immediately using cached permissions; refresh in background
            setLoading(false);
            void loadPermissions(roleCode);
            return;
          } else {
            await loadPermissions(roleCode);
          }
        } catch (error) {
          console.error('Error parsing stored user:', error);
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          localStorage.removeItem('permissions');
          localStorage.removeItem('selectedRole');
          localStorage.removeItem('language');
        }
      } else if (isSsoEnabled()) {
        try {
          const sso = await trySsoSession();
          if (sso?.token && sso?.user) {
            await persistAuthSession(sso);
          } else {
            const storedLanguage = localStorage.getItem('language') || 'en';
            const lng = SUPPORTED_UI_LANG.includes(storedLanguage as (typeof SUPPORTED_UI_LANG)[number])
              ? storedLanguage
              : 'en';
            setLanguage(lng);
            void i18n.changeLanguage(lng);
          }
        } catch {
          const storedLanguage = localStorage.getItem('language') || 'en';
          const lng = SUPPORTED_UI_LANG.includes(storedLanguage as (typeof SUPPORTED_UI_LANG)[number])
            ? storedLanguage
            : 'en';
          setLanguage(lng);
          void i18n.changeLanguage(lng);
        }
      } else {
        const storedLanguage = localStorage.getItem('language') || 'en';
        const lng = SUPPORTED_UI_LANG.includes(storedLanguage as (typeof SUPPORTED_UI_LANG)[number])
          ? storedLanguage
          : 'en';
        setLanguage(lng);
        void i18n.changeLanguage(lng);
      }

      setLoading(false);
    };

    void bootstrapAuth();
  }, []);

  useEffect(() => {
    if (!isAuthenticated || loading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const profile = await api.users.getActiveProfile();
        if (cancelled) return;
        setUser((prev) => {
          if (!prev) return prev;
          // Refresh region assignments so old RO/RC accounts stay usable after
          // any login session that cached an outdated user blob: prefer the
          // active-profile arrays (modern `user_regions`) but fall back to the
          // legacy `users.region` single value when modern is empty.
          const profileRegions = Array.isArray(profile.regions) ? profile.regions : [];
          const prevRegions = Array.isArray(prev.regions) ? prev.regions : [];
          const nextRegions = profileRegions.length > 0 ? profileRegions : prevRegions;
          const profileLegacyRegion =
            'region' in profile ? (profile as { region?: string | null }).region ?? null : undefined;
          const prevLegacyRegion = (prev as { region?: string | null }).region ?? null;
          const nextLegacyRegion =
            profileLegacyRegion !== undefined ? profileLegacyRegion : prevLegacyRegion;
          const next: User = {
            ...prev,
            language: profile.language || prev.language || 'en',
            country: profile.country ?? prev.country,
            regions: nextRegions,
            region: nextLegacyRegion ?? undefined,
            display_name: profile.display_name ?? prev.display_name,
            first_name: profile.first_name ?? prev.first_name,
            last_name: profile.last_name ?? prev.last_name,
            role_name: profile.role_name ?? prev.role_name,
            phone_number: profile.phone_number ?? prev.phone_number,
            profile_picture_url: profile.profile_picture_url ?? prev.profile_picture_url,
          };
          localStorage.setItem('user', JSON.stringify(next));
          return next;
        });
        const lng = profile.language || localStorage.getItem('language') || 'en';
        if (SUPPORTED_UI_LANG.includes(lng as (typeof SUPPORTED_UI_LANG)[number])) {
          setLanguage(lng);
          localStorage.setItem('language', lng);
          await i18n.changeLanguage(lng);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, loading, user?.id]);

  const login = async (email: string, password: string) => {
    try {
      const result = await authService.login(email, password);

      if (result.token && result.user) {
        await persistAuthSession(result);
        return { success: true };
      }

      return { success: false, error: 'Login failed' };
    } catch (error: any) {
      return {
        success: false,
        error: error.response?.data?.error || error.message || 'Login failed',
      };
    }
  };

  const logout = () => {
    authService.logout();
    setUser(null);
    setPermissions([]);
    setSelectedRole(null);
    setLanguage('en');
    setIsAuthenticated(false);
    localStorage.removeItem('selectedRole');
    localStorage.removeItem('language');
    void i18n.changeLanguage('en');

    const pathPrefix = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
    if (isSsoEnabled()) {
      // /login is the OIDC callback in nginx — redirect to app root so the SPA can show login client-side.
      const postLogoutUrl = `${window.location.origin}${pathPrefix}/`;
      const signOut = `${pathPrefix}/oauth2/sign_out?rd=${encodeURIComponent(postLogoutUrl)}`;
      window.location.assign(signOut);
    } else {
      window.location.assign(authEntryBrowserPath());
    }
  };

  const handleLanguageChange = (lang: string) => {
    const lng = SUPPORTED_UI_LANG.includes(lang as (typeof SUPPORTED_UI_LANG)[number]) ? lang : 'en';
    setLanguage(lng);
    localStorage.setItem('language', lng);
    void i18n.changeLanguage(lng);
  };

  const handleRoleChange = async (roleCode: string) => {
    setSelectedRole(roleCode);
    localStorage.setItem('selectedRole', roleCode);
    await loadPermissions(roleCode);
  };

  const switchSelectedRole = async (roleCode: string) => {
    if (!user || !Array.isArray(user.roles)) return;
    if (!SWITCHABLE_PORTAL_CODES.includes(roleCode)) {
      console.warn(`switchSelectedRole: ignoring non-RO/GD code "${roleCode}"`);
      return;
    }
    const owns = user.roles.some((r) => r.code === roleCode);
    if (!owns) {
      console.warn(`switchSelectedRole: user does not have role "${roleCode}"`);
      return;
    }
    await handleRoleChange(roleCode);
  };

  const isMultiPortalUser = computeIsMultiPortalUser(user?.roles);

  const hasPermission = (moduleKey: string, requiredLevel: 'read_only' | 'full' = 'read_only') => {
    return checkPermission(permissions, moduleKey, requiredLevel);
  };

  const refreshPermissions = async () => {
    await loadPermissions(selectedRole);
  };

  const updateUser = (updatedUserData: User) => {
    setUser(updatedUserData);
    localStorage.setItem('user', JSON.stringify(updatedUserData));
  };

  const value: AuthContextType = {
    user,
    setUser: updateUser,
    permissions,
    selectedRole,
    setSelectedRole: handleRoleChange,
    switchSelectedRole,
    isMultiPortalUser,
    language,
    setLanguage: handleLanguageChange,
    isAuthenticated,
    loading,
    login,
    logout,
    hasPermission,
    refreshPermissions
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

