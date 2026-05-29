import express from 'express';
import { body } from 'express-validator';
import authController from '../controllers/authController.js';
import authenticate from '../middleware/auth.js';
import { loginRateLimit } from '../middleware/loginRateLimit.js';

const router = express.Router();

// Validation rules
const loginValidation = [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty().withMessage('Password is required')
];

const registerValidation = [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
  body('roleId').isInt().withMessage('Valid roleId is required'),
  body('language').optional().isIn(['en', 'ja', 'de', 'es', 'it', 'fr']).withMessage('Invalid language')
];

// Routes
router.post('/sso-session', authController.ssoSession.bind(authController));
router.post('/login', loginRateLimit, loginValidation, authController.login.bind(authController));
router.post('/register', authenticate, registerValidation, authController.register.bind(authController));
router.get('/me', authenticate, authController.getMe.bind(authController));
router.get('/me/permissions', authenticate, authController.getPermissions.bind(authController));

export default router;

