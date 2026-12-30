import { apiLimit } from '../middleware/rateLimit';
import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';

const router = Router();

// GET /api/activity/recent - Get recent activity for the user
router.get('/recent', apiLimit, authenticateToken, (req: Request, res: Response) => {
    // Activity is not recorded yet, so report none.
    res.json([]);
});

export default router;
