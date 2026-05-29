import userService from '../services/userService.js';
import { validationResult } from 'express-validator';

function toActiveProfileDto(user) {
  if (!user) return null;
  const primaryRole = user.roles && user.roles[0];
  const countryArr = Array.isArray(user.country) ? user.country : user.country ? [user.country] : [];
  const regionArr = Array.isArray(user.regions) ? user.regions : user.regions ? [user.regions] : [];
  return {
    id: String(user.id),
    email: user.email,
    display_name: user.name || user.email,
    first_name: (user.name || '').split(' ')[0] || '',
    last_name: (user.name || '').split(' ').slice(1).join(' ') || '',
    phone_number: user.mobile || '',
    job_title: '',
    department: '',
    profile_picture_url: null,
    role_id: primaryRole ? String(primaryRole.id) : '',
    role_name: primaryRole ? primaryRole.name : '',
    is_active: user.is_active,
    language: user.language || 'en',
    country: countryArr,
    regions: regionArr,
    // Legacy single-region field on `users`. Older RC/RO accounts may have this
    // populated even when `user_regions` is empty, so we expose it to the
    // frontend so AuthContext can keep it usable for region scoping.
    region: user.region ?? null,
    sso_id: user.sso_id ?? null,
    address: user.address ?? null,
  };
}

class UserController {
  async getAll(req, res, next) {
    try {
      const roleIdRaw = req.query.roleId;
      const roleIdParsed =
        roleIdRaw !== undefined && roleIdRaw !== ''
          ? parseInt(String(roleIdRaw), 10)
          : undefined;
      const filters = {
        isActive: req.query.isActive !== undefined ? req.query.isActive === 'true' : undefined,
        roleId: roleIdParsed !== undefined && !Number.isNaN(roleIdParsed) ? roleIdParsed : undefined,
        search: req.query.search
      };
      const users = await userService.getAll(filters);
      res.json(users);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async getById(req, res, next) {
    try {
      const user = await userService.getById(req.params.id);
      const { password_hash, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(404).json({ error: error.message });
    }
  }

  /** Current user profile (for header/profile page) - must be before getById so /active is not treated as id */
  async getActive(req, res, next) {
    try {
      const user = await userService.getById(String(req.user.id));
      if (!user) return res.status(404).json({ error: 'User not found' });
      res.json(toActiveProfileDto(user));
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async updateActive(req, res, next) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }
      const { display_name, first_name, last_name, phone_number, language, sso_id, address } = req.body;
      const patch = {};
      if (display_name !== undefined) patch.display_name = display_name;
      if (first_name !== undefined) patch.first_name = first_name;
      if (last_name !== undefined) patch.last_name = last_name;
      if (phone_number !== undefined) patch.phone_number = phone_number;
      if (language !== undefined) patch.language = language;
      if (sso_id !== undefined) patch.sso_id = sso_id;
      if (address !== undefined) patch.address = address;
      const updated = await userService.patchActiveProfile(req.user.id, patch);
      res.json(toActiveProfileDto(updated));
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async create(req, res, next) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const user = await userService.create(req.body);
      const { password_hash, ...userWithoutPassword } = user;
      res.status(201).json(userWithoutPassword);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async update(req, res, next) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const requestingUserId = req.user ? req.user.id : null;
      const user = await userService.update(req.params.id, req.body, requestingUserId);
      const { password_hash, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async activate(req, res, next) {
    try {
      const user = await userService.activate(req.params.id);
      const { password_hash, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async deactivate(req, res, next) {
    try {
      const user = await userService.deactivate(req.params.id);
      const { password_hash, ...userWithoutPassword } = user;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async delete(req, res, next) {
    try {
      await userService.delete(req.params.id);
      res.json({ message: 'User deleted successfully' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async getUserRoles(req, res, next) {
    try {
      const roles = await userService.getUserRoles(req.params.id);
      res.json(roles);
    } catch (error) {
      res.status(404).json({ error: error.message });
    }
  }

  async assignRole(req, res, next) {
    try {
      const roles = await userService.assignRole(req.params.id, req.body.roleId);
      res.json(roles);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async removeRole(req, res, next) {
    try {
      const roles = await userService.removeRole(req.params.id, req.params.roleId);
      res.json(roles);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async broadcastNotification(req, res, next) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }
      const { userIds, title, message, type, additionalEmails } = req.body;
      const result = await userService.broadcastInAppNotification({
        userIds: Array.isArray(userIds) ? userIds : [],
        title,
        message,
        type: type || 'info',
        additionalEmails: Array.isArray(additionalEmails) ? additionalEmails : [],
      });
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }
}

export default new UserController();

