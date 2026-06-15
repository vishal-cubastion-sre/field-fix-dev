import { SignatureService } from '../services/SignatureService.js';
import { FieldFixSignatureModel } from '../models/FieldFixSignatureModel.js';

/**
 * SignatureController — HTTP handlers for profile signatures + per-FF signature listing.
 *
 * Routes wired in backend/routes/signatures.js.
 */
export class SignatureController {
  /** GET /api/me/signature — returns the signed-in user's active profile signature (metadata only). */
  static async getMine(req, res, next) {
    try {
      if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' });
      const row = await SignatureService.getProfileSignature(req.user.id);
      if (!row) return res.json(null);
      res.json({
        id: row.id,
        source: row.source,
        file_name: row.file_name,
        mime_type: row.mime_type,
        active: row.active,
        created_at: row.created_at,
        updated_at: row.updated_at,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/me/signature/image — returns the active profile signature as a base64 data URL
   * for the SignatureCaptureDialog "use profile" preview.
   */
  static async getMineImage(req, res, next) {
    try {
      if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' });
      const data = await SignatureService.getProfileSignatureBase64(req.user.id);
      if (!data) return res.json({ data_url: null });
      res.json({
        data_url: `data:${data.mimeType};base64,${data.base64}`,
        mime_type: data.mimeType,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/me/signature — replace the active profile signature.
   * Body: { source: 'drawn'|'uploaded', payload: '<data-url-or-base64>' }
   */
  static async saveMine(req, res, next) {
    try {
      if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' });
      const { source, payload } = req.body || {};
      if (!source || !payload) {
        return res.status(400).json({ error: 'source and payload are required' });
      }
      const row = await SignatureService.saveProfileSignature(req.user.id, { source, payload });
      res.json({
        id: row.id,
        source: row.source,
        file_name: row.file_name,
        mime_type: row.mime_type,
        active: row.active,
        created_at: row.created_at,
        updated_at: row.updated_at,
      });
    } catch (error) {
      if (error.message?.startsWith('Empty signature') || error.message?.startsWith('Signature payload')) {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  /** DELETE /api/me/signature — deactivate the profile signature (history preserved). */
  static async deactivateMine(req, res, next) {
    try {
      if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' });
      const row = await SignatureService.getProfileSignature(req.user.id);
      if (!row) return res.json({ deactivated: false });
      const { UserSignatureModel } = await import('../models/UserSignatureModel.js');
      await UserSignatureModel.deactivate(req.user.id);
      res.json({ deactivated: true });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/field-fixes/:id/signatures — list of slot signatures applied to a FF.
   * Used by the FE approval banner to show which slots are signed.
   */
  static async listForFieldFix(req, res, next) {
    try {
      const rows = await FieldFixSignatureModel.listByFieldFix(req.params.id);
      res.json(rows.map((r) => ({
        slot: r.slot,
        signed_by_user_id: r.signed_by_user_id,
        signed_by_name: r.signed_by_name,
        signed_by_email: r.signed_by_email,
        source: r.source,
        file_name: r.file_name,
        mime_type: r.mime_type,
        signed_at: r.signed_at,
        signature_hash: r.signature_hash,
      })));
    } catch (error) {
      next(error);
    }
  }
}
