/**
 * ============================================================================
 * EXPRESS ROUTER: SYSTEM SETTINGS (settingsRoutes.js)
 * ============================================================================
 * Defines REST API endpoints for dynamic admin settings.
 */

import express from 'express';
import { getSettings, updateSettings } from '../controllers/settingsController.js';
import { adminCan } from '../../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', getSettings);
router.put('/', ...adminCan('website', 'edit'), updateSettings);

export default router;
