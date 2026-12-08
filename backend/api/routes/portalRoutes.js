/**
 * ROUTES: /api/portal  (student portal — "My Batch")
 */
import express from 'express';
import rateLimit from 'express-rate-limit';
import { requireStudent } from '../../middleware/authMiddleware.js';
import { getPortal, getMyPhoto, setMyPhoto, getMyCertificate, verifyIdCard } from '../controllers/portalController.js';
import { requestCertificate } from '../controllers/certificateController.js';

const router = express.Router();

// Public: QR on the student ID card (needs the key in the QR). 60 look-ups / minute / IP in production.
const verifyLimiter = rateLimit({
  skip: () => process.env.NODE_ENV !== 'production',
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many look-ups. Please wait a minute and try again.' }
});
router.get('/verify-id/:studentId', verifyLimiter, verifyIdCard);

router.get('/me', requireStudent, getPortal);
router.get('/me/photo', requireStudent, getMyPhoto);
router.put('/me/photo', requireStudent, setMyPhoto);
router.get('/me/certificates/:id', requireStudent, getMyCertificate);
router.post('/me/certificate-request', requireStudent, requestCertificate);

export default router;
