/**
 * ============================================================================
 * API ROUTER: TEAM ROUTES (teamRoutes.js)
 * ============================================================================
 * Defines REST API endpoints for CodeGuru Staff & Tech Instructors.
 */

import express from 'express';
import { getTeam, addTeamMember, updateTeamMember, deleteTeamMember } from '../controllers/teamController.js';
import { adminCan } from '../../middleware/authMiddleware.js';

const router = express.Router();

/**
 * @api    GET /api/team
 * @desc   Retrieves all staff instructor profiles
 * @access Public
 */
router.get('/', getTeam);

/**
 * @api    POST /api/team
 * @desc   Creates a new instructor profile
 * @access Admin Private
 */
router.post('/', ...adminCan('website', 'add'), addTeamMember);

/**
 * @api    PUT /api/team/:id
 * @desc   Updates an instructor profile by ID
 * @access Admin Private
 */
router.put('/:id', ...adminCan('website', 'edit'), updateTeamMember);

/**
 * @api    DELETE /api/team/:id
 * @desc   Deletes an instructor profile by ID
 * @access Admin Private
 */
router.delete('/:id', ...adminCan('website', 'delete'), deleteTeamMember);

export default router;
