import express from 'express';
import masterController from '../controllers/masterController.js';

const router = express.Router();

// Routes
// Note: Validation is handled in the controller/service layer
// since field names vary by master type (region_code, country_code, etc.)
// Must be before /:type so "countries-by-regions" is not captured as type
router.get('/countries-by-regions', masterController.getCountriesByRegions.bind(masterController));
router.get('/:type', masterController.getAll.bind(masterController));
router.get('/:type/:id', masterController.getById.bind(masterController));
router.post('/:type', masterController.create.bind(masterController));
router.put('/:type/:id', masterController.update.bind(masterController));
router.delete('/:type/:id', masterController.delete.bind(masterController));

export default router;

