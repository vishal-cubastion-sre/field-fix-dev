import { NotificationModel } from '../models/NotificationModel.js';
import { emitToUsers } from '../realtime/notificationSocket.js';
import { buildLocalizedBellRows, sendBellEmailsForPrefs } from './bellNotificationEmail.js';

export class NotificationService {
  static async getAllNotifications(userId, limit = 100) {
    return await NotificationModel.findAll(userId, limit);
  }

  static async markAsRead(id, userId = null) {
    await NotificationModel.markAsRead(id, userId);
  }

  static async markAllAsRead(userId) {
    if (!userId) {
      throw new Error('user_id required');
    }
    await NotificationModel.markAllAsRead(userId);
  }

  static async createNotification(data) {
    if (!data.user_id || !data.type || !data.title || !data.message) {
      throw new Error('Missing required fields');
    }
    const idType = await NotificationModel.getNotificationsUserIdType();
    const { rows, prefs } = await buildLocalizedBellRows({
      userIds: [data.user_id],
      idType,
      baseTitle: String(data.title),
      baseMessage: String(data.message),
      isMessageHtml: false,
    });
    const row = rows[0] || {
      user_id: data.user_id,
      title: String(data.title).slice(0, 255),
      message: String(data.message).slice(0, 10000),
    };
    const notification = await NotificationModel.create({
      ...data,
      title: row.title,
      message: row.message,
    });
    emitToUsers([notification.user_id], 'in_app_notification:new', {
      notificationId: notification.id,
      source: 'api_notifications',
    });
    void sendBellEmailsForPrefs(prefs, [row], { isMessageHtml: false }).catch((e) =>
      console.error('[NotificationService] email:', e?.message || e)
    );
    return notification;
  }

  static async cleanupExpired() {
    const deletedCount = await NotificationModel.deleteExpired();
    return { deleted: deletedCount };
  }
}

