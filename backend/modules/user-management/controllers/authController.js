import authService from '../services/authService.js';
import { validationResult } from 'express-validator';

class AuthController {
  async ssoSession(req, res) {
    try {
      const result = await authService.createSessionFromTrustedSsoHeaders({
        emailFromHeader:
          req.headers['x-auth-request-email'] ||
          req.headers['x-auth-request-preferred-username'],
        userFromHeader: req.headers['x-auth-request-user'],
      });
      res.json(result);
    } catch (error) {
      res.status(401).json({ error: error.message });
    }
  }

  async login(req, res, next) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const { email, password } = req.body;
      const result = await authService.login(email, password);
      res.json(result);
    } catch (error) {
      res.status(401).json({ error: error.message });
    }
  }

  async register(req, res, next) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const result = await authService.register(req.body);
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async getMe(req, res, next) {
    try {
      const user = await authService.getMe(req.user.id);
      res.json(user);
    } catch (error) {
      res.status(404).json({ error: error.message });
    }
  }

  async getPermissions(req, res, next) {
    try {
      // Optional roleCode query parameter for filtering permissions by role
      const roleCode = req.query.roleCode || null;
      const permissions = await authService.getPermissions(req.user.id, roleCode, {
        user: req.user,
      });
      res.json(permissions);
    } catch (error) {
      res.status(404).json({ error: error.message });
    }
  }
}

export default new AuthController();

