/**
 * ============================================================================
 * API ROUTER: BATCHES & DAILY TOPICS (batchRoutes.js)   mounted at /api/batches
 * ============================================================================
 * Staff routes need the "batches" permission; GET /me is for logged-in students.
 * Fixed paths (/me, /meta/teachers, /topics/:topicId) are registered before /:id.
 */

import express from 'express';
import { adminCan, requireStudent } from '../../middleware/authMiddleware.js';
import {
  listBatches, getBatch, createBatch, updateBatch, deleteBatch, updateBatchStudents,
  listTopics, addTopic, deleteTopic, listTeachers, myBatches
} from '../controllers/batchController.js';

const router = express.Router();

// Student portal: my batches + last 10 topics each
router.get('/me', requireStudent, myBatches);

router.get('/meta/teachers', ...adminCan('batches', 'view'), listTeachers);
router.delete('/topics/:topicId', ...adminCan('batches', 'edit'), deleteTopic);

router.get('/', ...adminCan('batches', 'view'), listBatches);
router.post('/', ...adminCan('batches', 'add'), createBatch);
router.get('/:id', ...adminCan('batches', 'view'), getBatch);
router.put('/:id', ...adminCan('batches', 'edit'), updateBatch);
router.delete('/:id', ...adminCan('batches', 'delete'), deleteBatch);
router.post('/:id/students', ...adminCan('batches', 'edit'), updateBatchStudents);
router.get('/:id/topics', ...adminCan('batches', 'view'), listTopics);
// Daily topic: teachers have batches:edit (not add)
router.post('/:id/topics', ...adminCan('batches', 'edit'), addTopic);

export default router;
