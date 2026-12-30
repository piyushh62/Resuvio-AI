import { apiLimit } from '../middleware/rateLimit';
import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { createOrder, verifyPayment, getPaymentStatus } from '../controllers/payment.controller';

const router = Router();

// POST /api/payments/create-order - Create Razorpay order (authenticated)
router.post('/create-order', apiLimit, authenticateToken, createOrder);

// POST /api/payments/verify - Verify payment signature (authenticated)
router.post('/verify', apiLimit, authenticateToken, verifyPayment);

// GET /api/payments/status - Get current subscription status (authenticated)
router.get('/status', apiLimit, authenticateToken, getPaymentStatus);

export default router;
