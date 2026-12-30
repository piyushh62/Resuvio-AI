import { apiLimit, processingLimit } from '../middleware/rateLimit';
import { checkCredits } from '../middleware/credit.middleware';
import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import upload from '../config/multer.config';
import {
    aiAssistResumeField,
    deleteWorkspaceResume,
    downloadGeneratedResume,
    duplicateWorkspaceResume,
    generateResume,
    getGeneratedResumes,
    getWorkspaceResume,
    getWorkspaceResumes,
    parseResumeUploadForWorkspace,
    parseResumeTextForWorkspace,
    saveWorkspaceResume,
    analyzeWorkspaceResume,
} from '../controllers/builder.controller';
import { exportResume } from '../controllers/export.controller';

const router = Router();

// GET /api/builder/generated - Get list of generated resumes for the user
router.get(
    '/generated',
    apiLimit,
    authenticateToken,
    getGeneratedResumes
);

// POST /api/builder/generate - Generate a resume based on input data
router.post(
    '/generate',
    processingLimit,
    authenticateToken, // Ensure user is authenticated
    checkCredits('aiAssist'),
    generateResume // Use the controller function
);

// POST /api/builder/workspace - Create or update a structured resume workspace
router.post(
    '/workspace',
    apiLimit,
    authenticateToken,
    saveWorkspaceResume
);

// GET /api/builder/workspaces - List structured resume workspaces
router.get(
    '/workspaces',
    apiLimit,
    authenticateToken,
    getWorkspaceResumes
);

// GET /api/builder/workspace/:resumeId - Load one structured resume workspace
router.get(
    '/workspace/:resumeId',
    apiLimit,
    authenticateToken,
    getWorkspaceResume
);

// POST /api/builder/assist - Improve one resume field with AI
router.post(
    '/assist',
    processingLimit,
    authenticateToken,
    checkCredits('aiAssist'),
    aiAssistResumeField
);

// POST /api/builder/parse-upload - Parse PDF/DOCX and prefill workspace data
router.post(
    '/parse-upload',
    processingLimit,
    authenticateToken,
    upload.single('resumeFile'),
    parseResumeUploadForWorkspace
);

// POST /api/builder/parse-text - Parse raw text and prefill workspace data
router.post(
    '/parse-text',
    processingLimit,
    authenticateToken,
    parseResumeTextForWorkspace
);

// GET /api/builder/download/:generatedResumeId - Download a generated resume as PDF
router.get(
    '/download/:generatedResumeId',
    processingLimit,
    authenticateToken, // Ensure user is authenticated
    (req, res, next) => req.method === 'HEAD' ? next() : checkCredits('pdfDownload')(req, res, next),
    downloadGeneratedResume // Use the download controller function
);

// DELETE /api/builder/workspace/:resumeId - Delete a resume workspace
router.delete(
    '/workspace/:resumeId',
    apiLimit,
    authenticateToken,
    deleteWorkspaceResume
);

// POST /api/builder/workspace/:resumeId/duplicate - Duplicate a resume workspace
router.post(
    '/workspace/:resumeId/duplicate',
    processingLimit,
    authenticateToken,
    duplicateWorkspaceResume
);

// POST /api/builder/export - Export a resume workspace as PDF or DOCX
router.post(
    '/export',
    processingLimit,
    authenticateToken,
    (req, res, next) => req.body?.format === 'pdf' ? checkCredits('pdfDownload')(req, res, next) : next(),
    exportResume
);

// POST /api/builder/workspace/:resumeId/analyze - Analyze a workspace ATS score
router.post(
    '/workspace/:resumeId/analyze',
    processingLimit,
    authenticateToken,
    checkCredits('resumeAnalysis'),
    analyzeWorkspaceResume
);

export default router;
