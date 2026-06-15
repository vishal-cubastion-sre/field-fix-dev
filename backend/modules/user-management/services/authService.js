import jwt from 'jsonwebtoken';
import validator from 'validator';
import jwtConfig from '../config/jwt.js';
import User from '../models/User.js';
import UserRole from '../models/UserRole.js';
import RolePermission from '../models/RolePermission.js';
import Module from '../models/Module.js';
import { hashPassword, comparePassword } from '../utils/password.js';

const SWITCHABLE_PORTAL_CODES = ['RC_USER', 'RC', 'GD_USER', 'GD'];
const ROLE_DEFAULT_PRIORITY = ['RC_USER', 'RC', 'GD_USER', 'GD'];

function pickDefaultRoGdCode(roles) {
  if (!roles?.length) return null;
  for (const code of ROLE_DEFAULT_PRIORITY) {
    const hit = roles.find((r) => r.code === code);
    if (hit) return hit.code;
  }
  return roles[0]?.code ?? null;
}

function resolveRoleCodeForPermissions(user, roleCode = null) {
  const roles = user?.roles || [];
  const roGdRoles = roles.filter((r) => SWITCHABLE_PORTAL_CODES.includes(r.code));
  if (roGdRoles.length === 0) {
    return { effectiveRoleCode: roleCode, permissionsRoleCode: roleCode };
  }
  if (roleCode) {
    return { effectiveRoleCode: roleCode, permissionsRoleCode: roleCode };
  }
  const defaultCode = pickDefaultRoGdCode(roGdRoles) ?? roGdRoles[0].code;
  return { effectiveRoleCode: defaultCode, permissionsRoleCode: defaultCode };
}

function mapUserRolesFromRecord(user) {
  const roles = user?.roles;
  if (!Array.isArray(roles) || roles.length === 0) {
    return null;
  }
  return roles.map((r) => ({
    role_id: r.id,
    role_code: r.code,
  }));
}

function looksLikeEmail(value) {
  return typeof value === 'string' && value.includes('@');
}

async function resolveAuthUserFromSsoHeaders({ emailFromHeader, userFromHeader }) {
  const emailRaw = (emailFromHeader || '').trim();
  const userRaw = (userFromHeader || '').trim();

  if (!emailRaw && !userRaw) {
    throw new Error('SSO identity missing');
  }

  if (emailRaw && looksLikeEmail(emailRaw)) {
    const normalized = validator.normalizeEmail(emailRaw, { all_lowercase: true });
    const email = typeof normalized === 'string' ? normalized : emailRaw.toLowerCase();
    const byEmail = await User.findByEmailForAuth(email);
    if (byEmail) return byEmail;
  }

  if (userRaw) {
    const byShortId = await User.findBySsoIdForAuth(userRaw);
    if (byShortId) return byShortId;
  }

  if (emailRaw && !looksLikeEmail(emailRaw)) {
    const byOidOrId = await User.findBySsoIdForAuth(emailRaw);
    if (byOidOrId) return byOidOrId;
  }

  return null;
}

class AuthService {
  /**
   * Issue app JWT after nginx + oauth2-proxy validated the browser session (auth_request).
   * Trust only when the request reaches the API via the frontend nginx (ClusterIP).
   */
  async createSessionFromTrustedSsoHeaders({ emailFromHeader, userFromHeader }) {
    const authUser = await resolveAuthUserFromSsoHeaders({
      emailFromHeader,
      userFromHeader,
    });

    if (!authUser) {
      throw new Error('Invalid email or password');
    }

    if (!authUser.is_active) {
      throw new Error('User account is deactivated');
    }

    return this.buildAuthResponse(authUser.id);
  }

  async login(email, password) {
    const authUser = await User.findByEmailForAuth(email);

    if (!authUser) {
      throw new Error('Invalid email or password');
    }

    if (!authUser.is_active) {
      throw new Error('User account is deactivated');
    }

    const isValidPassword = await comparePassword(password, authUser.password_hash);
    if (!isValidPassword) {
      throw new Error('Invalid email or password');
    }

    return this.buildAuthResponse(authUser.id);
  }

  async buildAuthResponse(userId) {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const token = this.generateToken(userId);
    const { password_hash, ...userWithoutPassword } = user;
    const { effectiveRoleCode, permissionsRoleCode } = resolveRoleCodeForPermissions(user);
    const permissions = await this.getPermissions(userId, permissionsRoleCode, { user });

    return {
      token,
      user: userWithoutPassword,
      permissions,
      selectedRole: effectiveRoleCode,
    };
  }

  async register(userData) {
    const { email, password, ...otherData } = userData;

    const existingUser = await User.findByEmailForAuth(email);
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    const passwordHash = await hashPassword(password);
    const user = await User.create({
      email,
      passwordHash,
      ...otherData
    });

    return this.buildAuthResponse(user.id);
  }

  async getMe(userId) {
    const user = await User.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const { password_hash, ...userWithoutPassword } = user;
    return userWithoutPassword;
  }

  async getPermissions(userId, roleCode = null, options = {}) {
    const { user: userRecord = null } = options;

    let userRoles = mapUserRolesFromRecord(userRecord);
    if (!userRoles) {
      userRoles = await UserRole.findByUser(userId);
    }

    if (userRoles.length === 0) {
      throw new Error('User has no roles assigned');
    }

    let rolesToCheck = userRoles;
    if (roleCode) {
      const filteredRole = userRoles.find((r) => r.role_code === roleCode);
      if (!filteredRole) {
        throw new Error(`User does not have role: ${roleCode}`);
      }
      rolesToCheck = [filteredRole];
    }

    const modules = await Module.findAll();
    const roleIds = rolesToCheck.map((r) => r.role_id);
    const allRolePermissions = await RolePermission.findByRoles(roleIds);

    const permissionsByRole = new Map();
    for (const perm of allRolePermissions) {
      if (!permissionsByRole.has(perm.role_id)) {
        permissionsByRole.set(perm.role_id, []);
      }
      permissionsByRole.get(perm.role_id).push(perm);
    }

    const permissionMap = new Map();

    for (const userRole of rolesToCheck) {
      const rolePermissions = permissionsByRole.get(userRole.role_id) || [];

      rolePermissions.forEach((perm) => {
        if (roleCode) {
          permissionMap.set(perm.module_key, perm.access);
        } else {
          const currentAccess = permissionMap.get(perm.module_key) || 'NONE';
          const newAccess = perm.access;

          if (newAccess === 'FULL' || (newAccess === 'READ' && currentAccess !== 'FULL')) {
            permissionMap.set(perm.module_key, newAccess);
          }
        }
      });
    }

    const result = [];

    for (const module of modules) {
      let access = permissionMap.get(module.key) || 'NONE';

      if (module.parent_key) {
        const parentAccess = permissionMap.get(module.parent_key) || 'NONE';
        if (parentAccess === 'NONE') {
          access = 'NONE';
        }
      }

      result.push({
        moduleKey: module.key,
        moduleName: module.name,
        access,
      });
    }

    return result;
  }

  generateToken(userId) {
    return jwt.sign({ userId }, jwtConfig.secret, {
      expiresIn: jwtConfig.expiresIn,
    });
  }
}

export default new AuthService();
