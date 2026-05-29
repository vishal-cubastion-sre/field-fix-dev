import { NotificationService } from '../services/NotificationService.js';

function requireUserId(req, res) {
  const userId = req.user?.id;
  if (userId == null) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  return userId;
}

export class NotificationController {
  static async getAll(req, res, next) {
    try {
      const userId = requireUserId(req, res);
      if (userId == null) return;
      const notifications = await NotificationService.getAllNotifications(userId);
      res.json(notifications);
    } catch (error) {
      next(error);
    }
  }

  static async markAsRead(req, res, next) {
    try {
      const { id } = req.params;
      const userId = req.user?.id;
      await NotificationService.markAsRead(id, userId);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  }

  static async markAllAsRead(req, res, next) {
    try {
      const userId = requireUserId(req, res);
      if (userId == null) return;
      await NotificationService.markAllAsRead(userId);
      res.json({ success: true });
    } catch (error) {
      if (error.message === 'user_id required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const notification = await NotificationService.createNotification(req.body);
      res.status(201).json(notification);
    } catch (error) {
      if (error.message === 'Missing required fields') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async cleanup(req, res, next) {
    try {
      const result = await NotificationService.cleanupExpired();
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
}

