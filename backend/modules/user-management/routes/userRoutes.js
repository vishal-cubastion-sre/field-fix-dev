import express from 'express';
import { body } from 'express-validator';
import userController from '../controllers/userController.js';

const router = express.Router();

// Validation rules
const createValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('roleId').optional().isInt().withMessage('Valid roleId is required'),
  body('roleIds').optional().isArray().withMessage('roleIds must be an array'),
  body('roleIds.*').optional().isInt().withMessage('Each roleId must be an integer'),
  body('language').optional().isIn(['en', 'ja', 'de', 'es', 'it', 'fr']).withMessage('Invalid language'),
  body('mobile').optional().trim().isLength({ max: 20 }).withMessage('Mobile number must be at most 20 characters'),
  body('ssoId').optional().trim().isLength({ max: 255 }).withMessage('SSO ID must be at most 255 characters'),
  body('address').optional().trim(),
  body('region').optional().isArray().withMessage('Region must be an array'),
  body('region.*').optional().trim().isLength({ max: 100 }).withMessage('Each region must be at most 100 characters'),
  body().custom((value) => {
    if (!value.roleId && (!value.roleIds || value.roleIds.length === 0)) {
      throw new Error('Either roleId or roleIds (with at least one role) is required');
    }
    return true;
  })
];

const patchActiveValidation = [
  body('display_name').optional().trim().notEmpty(),
  body('first_name').optional().trim(),
  body('last_name').optional().trim(),
  body('phone_number').optional().trim().isLength({ max: 50 }),
  body('language').optional().isIn(['en', 'ja', 'de', 'es', 'it', 'fr']).withMessage('Invalid language'),
  body('sso_id').optional().trim().isLength({ max: 255 }).withMessage('Short ID must be at most 255 characters'),
  body('address').optional().trim().isLength({ max: 2000 }).withMessage('Address must be at most 2000 characters'),
];

const broadcastNotificationValidation = [
  body('userIds').optional().isArray().withMessage('userIds must be an array'),
  body('userIds.*')
    .optional()
    .custom((value) => {
      const s = String(value ?? '').trim();
      if (/^\d+$/.test(s)) return true;
      if (
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
      ) {
        return true;
      }
      throw new Error('Each userId must be an integer or UUID');
    })
    .withMessage('Each userId must be an integer or UUID'),
  body('additionalEmails').optional().isArray().withMessage('additionalEmails must be an array'),
  body('additionalEmails.*').optional().isEmail().normalizeEmail(),
  body('title').trim().notEmpty().isLength({ max: 255 }).withMessage('Valid title is required'),
  body('message').trim().notEmpty().isLength({ max: 10000 }).withMessage('Valid message is required'),
  body('type')
    .optional()
    .isIn(['info', 'success', 'warning', 'error', 'system'])
    .withMessage('Invalid notification type'),
  body().custom((body) => {
    const ids = body.userIds;
    const em = body.additionalEmails;
    const hasIds = Array.isArray(ids) && ids.length > 0;
    const hasEm =
      Array.isArray(em) &&
      em.some((x) => String(x ?? '')
        .trim());
    if (!hasIds && !hasEm) {
      throw new Error('Provide at least one userId or one additional email');
    }
    return true;
  }),
];

const updateValidation = [
  body('name').optional().trim().notEmpty(),
  body('email').optional().isEmail().normalizeEmail(),
  body('password').optional().isLength({ min: 6 }),
  body('roleId').optional().isInt(),
  body('roleIds').optional().isArray().withMessage('roleIds must be an array'),
  body('roleIds.*').optional().isInt().withMessage('Each roleId must be an integer'),
  body('language').optional().isIn(['en', 'ja', 'de', 'es', 'it', 'fr']),
  body('mobile').optional().trim().isLength({ max: 20 }).withMessage('Mobile number must be at most 20 characters'),
  body('ssoId').optional().trim().isLength({ max: 255 }).withMessage('SSO ID must be at most 255 characters'),
  body('address').optional().trim(),
  body('region').optional().isArray().withMessage('Region must be an array'),
  body('region.*').optional().trim().isLength({ max: 100 }).withMessage('Each region must be at most 100 characters'),
  body('isActive').optional().isBoolean()
];

// Routes - /active must be before /:id
router.get('/active', userController.getActive.bind(userController));
router.patch('/active', patchActiveValidation, userController.updateActive.bind(userController));
router.post(
  '/broadcast-notification',
  broadcastNotificationValidation,
  userController.broadcastNotification.bind(userController)
);
router.get('/', userController.getAll.bind(userController));
router.get('/:id', userController.getById.bind(userController));
router.post('/', createValidation, userController.create.bind(userController));
router.put('/:id', updateValidation, userController.update.bind(userController));
router.patch('/:id/activate', userController.activate.bind(userController));
router.patch('/:id/deactivate', userController.deactivate.bind(userController));
router.delete('/:id', userController.delete.bind(userController));

// Role management routes
router.get('/:id/roles', userController.getUserRoles.bind(userController));
router.post('/:id/roles', userController.assignRole.bind(userController));
router.delete('/:id/roles/:roleId', userController.removeRole.bind(userController));

export default router;

