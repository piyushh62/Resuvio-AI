import { apiLimit, processingLimit, verificationLimit } from '../middleware/rateLimit';
import { checkCredits } from '../middleware/credit.middleware';
import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
// Import controller and multer config
import { uploadResume, analyzeResume, getUploadedResumes, getResumeById, deleteResume } from '../controllers/resume.controller';
import upload from '../config/multer.config'; // Import the configured multer instance

import { analysisJob } from '../controllers/analysisJob.controller';

const router = Router();

router.get('/jobs/:key', apiLimit, authenticateToken, analysisJob);
router.delete('/jobs/:key', apiLimit, authenticateToken, analysisJob);
router.post('/jobs/:key', verificationLimit, authenticateToken, processingLimit, analysisJob);
router.post('/jobs/:key/copy', verificationLimit, authenticateToken, processingLimit, analysisJob);

// GET /api/resumes - Get list of uploaded resumes for the user
router.get(
    '/', // Root path relative to /api/resumes
    apiLimit,
    authenticateToken,
    getUploadedResumes
);

// POST /api/resumes/upload - Upload and parse a resume
router.post(
    '/upload',
    authenticateToken,
    processingLimit,
    upload.single('resumeFile'), // Handle single file upload named 'resumeFile'
    uploadResume // Process the uploaded file
);

// POST /api/resumes/:resumeId/analyze - Analyze a specific resume
router.post(
    '/:resumeId/analyze',
    authenticateToken,
    processingLimit,
    checkCredits('resumeAnalysis'),
    analyzeResume // Call the analysis controller function
);

// GET /api/resumes/:id - Get a specific uploaded resume
router.get(
    '/:id',
    apiLimit,
    authenticateToken,
    getResumeById
);

// DELETE /api/resumes/:id - Delete a specific uploaded resume
router.delete(
    '/:id',
    apiLimit,
    authenticateToken,
    deleteResume
);
export default router; 