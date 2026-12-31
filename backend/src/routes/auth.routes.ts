import { authLimit } from '../middleware/rateLimit';
import { Router } from 'express';
import { signup } from '../controllers/auth.controller';

const router = Router();
router.post('/signup', authLimit, signup);

export default router;
