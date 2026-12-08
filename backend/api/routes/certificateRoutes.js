/**
 * ROUTES: /api/certificates  (module: certificates)
 * The public /verify/:certNo route needs no login and is registered before /:id.
 */
import express from 'express';
import rateLimit from 'express-rate-limit';
import { adminCan } from '../../middleware/authMiddleware.js';
import {
  verifyCertificate,
  getEligibility,
  listReadyAdmissions,
  issueCertificate,
  listCertificates,
  getCertificate,
  revokeCertificate,
  listCertificateRequests,
  approveCertificateRequest,
  rejectCertificateRequest
} from '../controllers/certificateController.js';

const router = express.Router();

// Public verification: 60 look-ups per minute per IP in production
const verifyLimiter = rateLimit({
  skip: () => process.env.NODE_ENV !== 'production',
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many look-ups. Please wait a minute and try again.' }
});
router.get('/verify/:certNo', verifyLimiter, verifyCertificate);

// Staff
router.get('/eligibility', ...adminCan('certificates', 'view'), getEligibility);
router.get('/admissions-ready', ...adminCan('certificates', 'view'), listReadyAdmissions);
router.get('/requests', ...adminCan('certificates', 'view'), listCertificateRequests);
router.post('/requests/:id/approve', ...adminCan('certificates', 'add'), approveCertificateRequest);
router.post('/requests/:id/reject', ...adminCan('certificates', 'edit'), rejectCertificateRequest);
router.get('/', ...adminCan('certificates', 'view'), listCertificates);
router.post('/', ...adminCan('certificates', 'add'), issueCertificate);
router.get('/:id', ...adminCan('certificates', 'view'), getCertificate);
router.post('/:id/revoke', ...adminCan('certificates', 'edit'), revokeCertificate);

export default router;
