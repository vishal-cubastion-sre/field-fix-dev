import { NotificationRecipientMasterModel } from '../models/NotificationRecipientMasterModel.js';

/**
 * NotificationRecipientController — admin CRUD over notification_recipient_master.
 * Routes mounted at /api/notification-recipients.
 */
export class NotificationRecipientController {
  static async list(req, res, next) {
    try {
      const { region_id, country_id, category, active } = req.query;
      const rows = await NotificationRecipientMasterModel.list({
        regionId: region_id === '' ? null : region_id || undefined,
        countryId: country_id === '' ? null : country_id || undefined,
        category: category || undefined,
        active: typeof active === 'string' ? active === 'true' : undefined,
      });
      res.json(rows.map(serialize));
    } catch (error) {
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const body = req.body || {};
      const errors = validate(body);
      if (errors.length) return res.status(400).json({ error: errors.join('; ') });
      const row = await NotificationRecipientMasterModel.insert({
        region_id: body.region_id || null,
        country_id: body.country_id || null,
        role_code: body.role_code || null,
        recipient_type: body.recipient_type || 'to',
        category: body.category || 'cs_cover_letter',
        email: String(body.email).trim().toLowerCase(),
        name: body.name || null,
        display_order: Number.isFinite(Number(body.display_order)) ? Number(body.display_order) : 0,
        is_primary: body.is_primary !== false,
        active: typeof body.active === 'boolean' ? body.active : true,
        created_by: req.user?.id || null,
      });
      res.status(201).json(serialize(row));
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'Recipient already exists for this scope+email' });
      }
      next(error);
    }
  }

  static async update(req, res, next) {
    try {
      const body = req.body || {};
      if (typeof body.email === 'string') body.email = body.email.trim().toLowerCase();
      body.updated_by = req.user?.id || null;
      const row = await NotificationRecipientMasterModel.update(req.params.id, body);
      if (!row) return res.status(404).json({ error: 'Recipient not found' });
      res.json(serialize(row));
    } catch (error) {
      next(error);
    }
  }

  static async remove(req, res, next) {
    try {
      const row = await NotificationRecipientMasterModel.softDelete(req.params.id, req.user?.id || null);
      if (!row) return res.status(404).json({ error: 'Recipient not found' });
      res.json(serialize(row));
    } catch (error) {
      next(error);
    }
  }
}

function validate(body) {
  const errors = [];
  if (!body.email || !/^.+@.+\..+$/.test(String(body.email))) errors.push('email is required and must be valid');
  if (!body.region_id && !body.country_id) {
    errors.push('region_id or country_id is required');
  }
  if (body.recipient_type && !['to', 'cc', 'bcc'].includes(body.recipient_type)) {
    errors.push("recipient_type must be 'to', 'cc', or 'bcc'");
  }
  return errors;
}

function serialize(row) {
  if (!row) return null;
  return {
    id: row.id,
    region_id: row.region_id || null,
    region_code: row.region_code || null,
    region_name: row.region_name || null,
    country_id: row.country_id || null,
    country_code: row.country_code || null,
    country_name: row.country_name || null,
    role_code: row.role_code || null,
    recipient_type: row.recipient_type,
    category: row.category,
    email: row.email,
    name: row.name || null,
    display_order: row.display_order,
    is_primary: row.is_primary !== false,
    active: row.active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
