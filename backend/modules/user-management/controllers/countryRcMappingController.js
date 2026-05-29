import { validationResult } from 'express-validator';
import countryRcMappingService from '../services/countryRcMappingService.js';

class CountryRcMappingController {
  async getAll(req, res) {
    try {
      let isActive = undefined;
      if (req.query.isActive !== undefined) {
        const value = String(req.query.isActive).toLowerCase();
        isActive = value === 'true' || value === '1';
      }

      const records = await countryRcMappingService.getAll({
        isActive,
        search: req.query.search,
        sortBy: req.query.sortBy,
        sortOrder: req.query.sortOrder
      });
      res.json(records);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async getDropdownData(req, res) {
    try {
      const data = await countryRcMappingService.getDropdownData();
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  }

  async getById(req, res) {
    try {
      const record = await countryRcMappingService.getById(req.params.id);
      res.json(record);
    } catch (error) {
      res.status(404).json({ error: error.message });
    }
  }

  async create(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const userId = req.user ? req.user.id : null;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const record = await countryRcMappingService.create(req.body, userId);
      res.status(201).json(record);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async update(req, res) {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
      }

      const userId = req.user ? req.user.id : null;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      const record = await countryRcMappingService.update(req.params.id, req.body, userId);
      res.json(record);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  async delete(req, res) {
    try {
      const userId = req.user ? req.user.id : null;
      if (!userId) {
        return res.status(401).json({ error: 'User not authenticated' });
      }

      await countryRcMappingService.delete(req.params.id, userId);
      res.json({ message: 'Mapping deleted successfully' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }
}

export default new CountryRcMappingController();

