import express from 'express';
import { body } from 'express-validator';
import countryRcMappingController from '../controllers/countryRcMappingController.js';

const router = express.Router();

const createOrUpdateValidation = [
  body('rcId').isInt({ min: 1 }).withMessage('Valid Regional Center is required'),
  body('countryId').isInt({ min: 1 }).withMessage('Valid Country is required')
];

router.get('/dropdowns', countryRcMappingController.getDropdownData.bind(countryRcMappingController));
router.get('/', countryRcMappingController.getAll.bind(countryRcMappingController));
router.get('/:id', countryRcMappingController.getById.bind(countryRcMappingController));
router.post('/', createOrUpdateValidation, countryRcMappingController.create.bind(countryRcMappingController));
router.put('/:id', createOrUpdateValidation, countryRcMappingController.update.bind(countryRcMappingController));
router.delete('/:id', countryRcMappingController.delete.bind(countryRcMappingController));

export default router;

