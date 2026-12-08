/**
 * ============================================================================
 * API ROUTER: HR & PLACEMENT RECORDS (placementRecordRoutes.js)
 * ============================================================================
 * Mounted at /api/placement-records (module: placements, branch-scoped).
 * The website placement posters live at /api/placements (different module).
 */

import express from 'express';
import { adminCan, requireStudent } from '../../middleware/authMiddleware.js';
import {
  listPlacementRecords,
  placementSummary,
  placementStudentOptions,
  placementBatchOptions,
  getPlacementRecord,
  createPlacementRecord,
  updatePlacementRecord,
  deletePlacementRecord,
  myPlacementRecords
} from '../controllers/placementRecordController.js';

const router = express.Router();

// Student (website) — before /:id
router.get('/me', requireStudent, myPlacementRecords);

// Staff
router.get('/summary', ...adminCan('placements', 'view'), placementSummary);
router.get('/meta/students', ...adminCan('placements', 'view'), placementStudentOptions);
router.get('/meta/batches', ...adminCan('placements', 'view'), placementBatchOptions);
router.get('/', ...adminCan('placements', 'view'), listPlacementRecords);
router.post('/', ...adminCan('placements', 'add'), createPlacementRecord);
router.get('/:id', ...adminCan('placements', 'view'), getPlacementRecord);
router.put('/:id', ...adminCan('placements', 'edit'), updatePlacementRecord);
router.delete('/:id', ...adminCan('placements', 'delete'), deletePlacementRecord);

export default router;
