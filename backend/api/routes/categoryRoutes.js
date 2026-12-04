/**
 * ============================================================================
 * ROUTER: COURSE CATEGORIES ROUTES (categoryRoutes.js)
 * ============================================================================
 * API endpoint routing for course category management.
 * Hardened with Master Admin authorization.
 */

import express from 'express';
import { getCategories, createCategory, updateCategory, deleteCategory } from '../controllers/categoryController.js';
import { adminCan } from '../../middleware/authMiddleware.js';

const router = express.Router();

router.get('/', getCategories);
router.post('/', ...adminCan('courses', 'add'), createCategory);
router.put('/:id', ...adminCan('courses', 'edit'), updateCategory);
router.delete('/:id', ...adminCan('courses', 'delete'), deleteCategory);

export default router;
