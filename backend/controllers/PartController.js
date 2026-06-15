import { PartService } from '../services/PartService.js';

export class PartController {
  static async getByFieldFixId(req, res, next) {
    try {
      const parts = await PartService.getPartsByFieldFixId(req.params.fieldFixId);
      res.json(parts);
    } catch (error) {
      next(error);
    }
  }

  static async create(req, res, next) {
    try {
      const part = await PartService.createPart(req.body);
      res.status(201).json(part);
    } catch (error) {
      next(error);
    }
  }

  static async createBulk(req, res, next) {
    try {
      const { field_fix_id, parts } = req.body;
      const insertedParts = await PartService.createPartsBulk(field_fix_id, parts);
      res.status(201).json(insertedParts);
    } catch (error) {
      if (error.message === 'Parts array is required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async replaceForFieldFix(req, res, next) {
    try {
      const { fieldFixId } = req.params;
      const parts = req.body?.parts ?? [];
      const insertedParts = await PartService.replacePartsForFieldFix(fieldFixId, parts);
      res.json(insertedParts);
    } catch (error) {
      if (error.message === 'Parts array is required' || error.message === 'field_fix_id is required') {
        return res.status(400).json({ error: error.message });
      }
      next(error);
    }
  }

  static async update(req, res, next) {
    try {
      const part = await PartService.updatePart(req.params.id, req.body);
      res.json(part);
    } catch (error) {
      if (error.message === 'Part not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }

  static async delete(req, res, next) {
    try {
      await PartService.deletePart(req.params.id);
      res.json({ message: 'Part deleted successfully' });
    } catch (error) {
      if (error.message === 'Part not found') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }
}

