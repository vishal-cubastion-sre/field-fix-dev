import express from 'express';
import { body } from 'express-validator';
import roleController from '../controllers/roleController.js';

const router = express.Router();

// Validation rules
const createValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('code').optional().trim(),
  body('referenceRoleId').optional().isInt().withMessage('Reference role ID must be an integer'),
  body('description').optional().trim(),
  body('isSystemRole').optional().isBoolean()
];

const updateValidation = [
  body('name').optional().trim().notEmpty(),
  body('code').optional().trim().notEmpty(),
  body('description').optional().trim()
];

// Routes
router.get('/', roleController.getAll.bind(roleController));
router.get('/:id', roleController.getById.bind(roleController));
router.post('/', createValidation, roleController.create.bind(roleController));
router.put('/:id', updateValidation, roleController.update.bind(roleController));
router.delete('/:id', roleController.delete.bind(roleController));

export default router;

