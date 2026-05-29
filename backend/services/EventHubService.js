import { EventHubProducerClient } from '@azure/event-hubs';
import { createLogger, azureErrorMeta } from '../utils/logger.js';

const log = createLogger('EventHub');

let producerClient = null;

function getClient() {
  if (!producerClient) {
    const connStr = process.env.EVENT_HUB_CONN_STRING;
    const hubName = process.env.EVENT_HUB_NAME;
    if (!connStr || !hubName) {
      log.warn('Connection string or hub name not configured; events will not be published');
      return null;
    }
    producerClient = new EventHubProducerClient(connStr, hubName);
    log.info('Event Hub producer client initialized', { hubName });
  }
  return producerClient;
}

export class EventHubService {
  static async publishNotificationEvent(notification, level, targetUserIds, extra = {}) {
    const client = getClient();
    if (!client) {
      log.debug('Skipping publish — Event Hub not configured');
      return;
    }

    try {
      const batch = await client.createBatch();
      const event = {
        body: {
          eventType: 'notification_released',
          notificationId: notification.notification_id,
          notificationType: notification.notification_type,
          title: notification.title,
          level,
          targetUserCount: targetUserIds.length,
          timestamp: new Date().toISOString(),
          ...(Array.isArray(extra.externalEmails) && extra.externalEmails.length > 0
            ? { externalEmails: extra.externalEmails }
            : {}),
        }
      };

      if (!batch.tryAdd(event)) {
        log.error('Event too large for batch', {
          notificationId: notification.notification_id,
          level,
        });
        return;
      }

      await client.sendBatch(batch);
      log.info('Published notification event', {
        notificationId: notification.notification_id,
        level,
        targetCount: targetUserIds.length,
      });
    } catch (error) {
      log.error('Failed to publish event', azureErrorMeta(error, {
        notificationId: notification.notification_id,
        level,
      }));
    }
  }

  static async close() {
    if (producerClient) {
      await producerClient.close();
      producerClient = null;
      log.debug('Event Hub producer client closed');
    }
  }
}
