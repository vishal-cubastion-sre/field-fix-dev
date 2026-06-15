import { FieldFixService } from './FieldFixService.js';
import { CampaignNotificationService } from './CampaignNotificationService.js';
import { NotificationMasterModel } from '../models/NotificationMasterModel.js';
import { FieldFixModel } from '../models/FieldFixModel.js';
import { parseContentLocalesInput } from '../utils/notificationLocale.js';
import { parseUuid } from '../utils/uuid.js';

function requireFieldFixId(fieldFixId) {
  const id = parseUuid(fieldFixId);
  if (!id) {
    const err = new Error('Invalid field fix id');
    err.statusCode = 400;
    throw err;
  }
  return id;
}

function userHasRoleCode(user, code) {
  const roles = user?.roles || [];
  return roles.some((r) => r.code === code || r.role_code === code);
}

function userCanAccessFieldFixCampaignNotifications(user) {
  if (userHasRoleCode(user, 'ADMIN')) return true;
  return (
    userHasRoleCode(user, 'CS_HQ_USER') ||
    userHasRoleCode(user, 'CS_APPROVER') ||
    userHasRoleCode(user, 'RC_USER') ||
    userHasRoleCode(user, 'RC') ||
    userHasRoleCode(user, 'GD_USER') ||
    userHasRoleCode(user, 'GD')
  );
}

function assertCanAccessFieldFixCampaignNotifications(user) {
  if (userCanAccessFieldFixCampaignNotifications(user)) return;
  const err = new Error('Forbidden');
  err.statusCode = 403;
  throw err;
}

function userCanCreateFieldFixNotification(user) {
  return (
    userHasRoleCode(user, 'CS_HQ_USER') ||
    userHasRoleCode(user, 'CS_APPROVER') ||
    userHasRoleCode(user, 'RC_USER') ||
    userHasRoleCode(user, 'RC')
  );
}

function assertUserCanCreateFieldFixNotification(user) {
  if (userCanCreateFieldFixNotification(user)) return;
  const err = new Error('Field fix notifications can only be created by CS or RC users');
  err.statusCode = 403;
  throw err;
}

export class FieldFixCampaignNotificationService {
  static async listForFieldFix(fieldFixId, user, scope = {}) {
    const id = requireFieldFixId(fieldFixId);
    await FieldFixService.getFieldFixById(id, user, scope);
    assertCanAccessFieldFixCampaignNotifications(user);
    return NotificationMasterModel.findByFieldFixId(id);
  }

  static async create(fieldFixId, user, body, files, scope = {}) {
    const id = requireFieldFixId(fieldFixId);
    await FieldFixService.getFieldFixById(id, user, scope);
    assertUserCanCreateFieldFixNotification(user);

    const content_locales = parseContentLocalesInput(body.content_locales);
    const data = {
      notification_type: body.notification_type,
      cft_number: body.cft_number,
      cft_team: body.cft_team,
      title: body.title,
      failure_description: body.failure_description,
      priority: body.priority,
      release_date: body.release_date || null,
      expiry_date: body.expiry_date || null,
      content_locales,
      field_fix_id: id,
      notification_origin: 'field_fix',
      initial_pending_with: 'CS',
    };

    if (!data.title || !data.notification_type) {
      const err = new Error('Title and notification_type are required');
      err.statusCode = 400;
      throw err;
    }

    const documentFiles = files?.documents || [];
    const vinFile = files?.vin_list?.[0] || null;

    const notification = await CampaignNotificationService.createNotification(
      data,
      documentFiles,
      vinFile,
      user.id
    );

    await CampaignNotificationService.copyFieldFixDocumentsToNotification(
      notification.notification_id,
      id,
      user.id
    );

    await CampaignNotificationService.copyFieldFixVinsToNotification(
      notification.notification_id,
      id
    );

    await CampaignNotificationService.regenerateNotificationVinListFile(notification.notification_id);

    return NotificationMasterModel.findById(notification.notification_id);
  }

  static async getAvailableRegions(fieldFixId, user, scope = {}) {
    const id = requireFieldFixId(fieldFixId);
    await FieldFixService.getFieldFixById(id, user, scope);
    assertCanAccessFieldFixCampaignNotifications(user);
    return FieldFixModel.getParticipatingRegionCenters(id);
  }

  static async getAvailableCountries(fieldFixId, notificationId, user, selectedRegionName = null, scope = {}) {
    const id = requireFieldFixId(fieldFixId);
    await FieldFixService.getFieldFixById(id, user, scope);
    assertCanAccessFieldFixCampaignNotifications(user);
    const notification = await NotificationMasterModel.findById(notificationId);
    if (!notification || String(notification.field_fix_id) !== String(id)) {
      const err = new Error('Notification not found for this field fix');
      err.statusCode = 404;
      throw err;
    }
    return CampaignNotificationService.getFieldFixScopedAvailableCountries(
      notificationId,
      id,
      user.id,
      selectedRegionName
    );
  }
}
