/**
 * API ROUTER: TESTS, MARKS & PROGRESS NOTES (teachingRoutes.js)   mounted at /api/teaching
 * Teachers have batches:edit, so they can create tests, enter marks and write notes for their own batches.
 * Course-complete review needs certificates:add.
 */
import express from 'express';
import { adminCan, requireAdmin, requireStudent } from '../../middleware/authMiddleware.js';
import {
  listAssessments, createAssessment, getAssessment, updateAssessment, deleteAssessment,
  listNotes, addNote, reviewNote, deleteNote, myResults
} from '../controllers/teachingController.js';

const router = express.Router();

/** batches:view or certificates:view (certificate desk sees course-complete requests) */
const canSeeNotes = (req, res, next) => {
  const p = req.access?.permissions || {};
  if (req.access?.isOwner || (p.batches || []).includes('view') || (p.certificates || []).includes('view')) return next();
  return res.status(403).json({ success: false, message: 'You do not have access to student notes' });
};

router.get('/me', requireStudent, myResults);

router.get('/assessments', ...adminCan('batches', 'view'), listAssessments);
router.post('/assessments', ...adminCan('batches', 'edit'), createAssessment);
router.get('/assessments/:id', ...adminCan('batches', 'view'), getAssessment);
router.put('/assessments/:id', ...adminCan('batches', 'edit'), updateAssessment);
router.delete('/assessments/:id', ...adminCan('batches', 'edit'), deleteAssessment);

router.get('/notes', requireAdmin, canSeeNotes, listNotes);
router.post('/notes', ...adminCan('batches', 'edit'), addNote);
router.put('/notes/:id/review', ...adminCan('certificates', 'add'), reviewNote);
router.delete('/notes/:id', ...adminCan('batches', 'edit'), deleteNote);

export default router;
