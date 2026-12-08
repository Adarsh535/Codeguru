/**
 * ============================================================================
 * API ROUTER: LEAD ROUTES (leadRoutes.js)
 * ============================================================================
 * Defines REST API endpoints for Student Lead Inquiries & CRM.
 */

import express from 'express';
import { getLeads, addLead, updateLeadStatus, deleteLead, updateLeadDetails, getTelegramStatus, sendTelegramTest } from '../controllers/leadController.js';
import {
  getCallQueue, listCallers, getCallerReport, autoAssignLeads, assignLead, logCall, getCallHistory
} from '../controllers/callingController.js';
import { getLeadPhotoAdmin } from '../controllers/portalController.js';
import { adminCan } from '../../middleware/authMiddleware.js';
import { getTalkReport } from '../controllers/counsellorReportController.js';
import { leadLimiter } from '../../middleware/rateLimiter.js';

const router = express.Router();

/**
 * @api    GET /api/leads
 * @desc   Retrieves student inquiry lead records
 * @access Admin Private (Requires Admin / Counselor JWT)
 */
router.get('/', ...adminCan('leads', 'view'), getLeads);

/**
 * @api    POST /api/leads
 * @desc   Submits a new student lead inquiry (rate limited: 5 per hour per IP)
 * @access Public / Inquiry Form
 */
router.post('/', leadLimiter, addLead);

/**
 * @api    POST /api/leads/update-details
 * @desc   Updates existing lead with student's Name and Email (Step 2 completion)
 * @access Public / Step 2
 */
router.post('/update-details', leadLimiter, updateLeadDetails);

/**
 * @api    PUT /api/leads/:id
 * @desc   Updates lead status ('New' | 'Contacted' | 'In Progress' | 'Enrolled')
 * @access Admin Private (Requires Admin / Counselor JWT)
 */
router.put('/:id', ...adminCan('leads', 'edit'), updateLeadStatus);

/**
 * Calling (Phase 3): call list, assigning leads to callers, call results, daily report.
 * Callers only see / update their own leads (checked in the controller).
 * (The /calling/* paths cannot clash with /:id: no route here matches GET /:id.)
 */
/**
 * Telegram alerts: status check + one-off test message (Settings/CRM header icon).
 */
router.get('/telegram/status', ...adminCan('leads', 'view'), getTelegramStatus);
router.post('/telegram/test', ...adminCan('leads', 'view'), sendTelegramTest);

router.get('/reports/talks', ...adminCan('leads', 'view'), getTalkReport);
router.get('/calling/queue', ...adminCan('leads', 'view'), getCallQueue);
router.get('/calling/callers', ...adminCan('leads', 'view'), listCallers);
router.get('/calling/report', ...adminCan('leads', 'view'), getCallerReport);
router.post('/calling/auto-assign', ...adminCan('leads', 'edit'), autoAssignLeads);
router.put('/:id/assign', ...adminCan('leads', 'edit'), assignLead);
router.post('/:id/call', ...adminCan('leads', 'edit'), logCall);
router.get('/:id/calls', ...adminCan('leads', 'view'), getCallHistory);

/**
 * @api    GET /api/leads/:id/photo
 * @desc   The lead's photo, once the visitor has registered and added one (by phone match)
 * @access Admin Private
 */
router.get('/:id/photo', ...adminCan('leads', 'view'), getLeadPhotoAdmin);

/**
 * @api    DELETE /api/leads/:id
 * @desc   Deletes a lead record by ID
 * @access Admin Private (Requires Admin / Counselor JWT)
 */
router.delete('/:id', ...adminCan('leads', 'delete'), deleteLead);

export default router;
