import { authLimit } from '../middleware/rateLimit';
import { Router } from 'express';
// Import controller functions
import { signup, login } from '../controllers/auth.controller'; // Import signup and login

const router = Router();

// Define authentication routes
router.post('/signup', authLimit, signup); // Use the imported signup controller
router.post('/login', authLimit, login); // Use the imported login controller

export default router; 