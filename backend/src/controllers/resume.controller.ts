import { jobRef } from './analysisJob.controller';
import { parseAnalysis } from '../models/resume-validation';
import { Request, Response } from 'express';
import { analysisTime } from '../models/analysisTime';

interface ApiError extends Error {
    code?: string;
    status?: string | number;
    response?: {
        status?: string | number;
        data?: { message?: string; };
    };
}

// import admin from 'firebase-admin'; // Keep for FieldValue type
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { Resume } from '../models/resume.model';
import { GoogleGenerativeAI } from '@google/generative-ai';
// Import initialized db from config
import { db } from '../config/firebase.config';
import admin from 'firebase-admin'; // Still needed for admin.firestore.FieldValue

interface CustomRequest extends Request {
    user?: admin.auth.DecodedIdToken;
}

// const db = admin.firestore(); // Removed: Use imported db

// Initialize Google Generative AI 
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
// const model = genAI.getGenerativeModel({ model: "gemini-pro" }); // Old model
const model = genAI.getGenerativeModel({ model: process.env.GEMINI_MODEL || "gemini-2.5-flash" });

// Placeholder for uploadResume function
export const uploadResume = async (req: CustomRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized: User not authenticated' });
            return;
        }
        const userId = req.user.uid;

        // Check if a file was uploaded by multer
        if (!req.file) {
            res.status(400).json({ message: 'Bad Request: No file uploaded' });
            return;
        }

        const file = req.file;
        let parsedText = '';

        console.log('Processing upload.');

        // Parse based on mimetype
        if (file.mimetype === 'application/pdf') {
            const data = await pdfParse(file.buffer);
            parsedText = data.text;
            console.log(`[upload]: PDF parsed successfully.`);
        } else if (file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
            const { value } = await mammoth.extractRawText({ buffer: file.buffer });
            parsedText = value;
            console.log(`[upload]: DOCX parsed successfully.`);
        } else {
            // This case should ideally be prevented by multer's fileFilter, but handle defensively
            res.status(400).json({ message: 'Unsupported file type' });
            return;
        }

        // Create Resume data object
        const resumeData: Omit<Resume, 'id'> = {
            userId: userId,
            originalFilename: file.originalname,
            parsedText: parsedText,
            uploadTimestamp: admin.firestore.FieldValue.serverTimestamp() as admin.firestore.Timestamp,
            // analysis field will be added later in Phase 3
        };

        // Use imported db service
        const key = req.body?.analysisKey;
        if (key) {
            if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(key) ||
                !parsedText.trim() || parsedText.length > 100000) {
                res.status(422).json({ message: 'Choose a readable PDF or DOCX with up to 100,000 characters.' });
                return;
            }
            const ref = jobRef(userId, key);
            const upload = db.collection('resumes').doc();
            const resumeId = await db.runTransaction(async tx => {
                const existing = (await tx.get(ref)).data();
                if (existing) return existing.source?.kind === 'upload' ? existing.source.id : null;
                tx.set(upload, resumeData);
                tx.set(ref, { state: 'uploaded', source: { kind: 'upload', id: upload.id } });
                return upload.id;
            });
            if (!resumeId) { res.status(409).json({ message: 'Upload stopped.' }); return; }
            res.status(201).json({ resumeId });
            return;
        }
        const resumeRef = await db.collection('resumes').add(resumeData);
        console.log(`[upload]: Resume data saved to Firestore with ID: ${resumeRef.id}`);

        // Respond with the ID of the newly created resume document
        res.status(201).json({ message: 'Resume uploaded and parsed successfully', resumeId: resumeRef.id });

    } catch (error: unknown) {
        if (error instanceof Error) {
            console.error("[upload]: Resume upload/parsing error:", error.message);
            res.status(500).json({ message: 'Internal server error during resume processing' });
        }
    }
};

// --- Analyze Resume Function ---
export const analyzeResume = async (req: CustomRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized: User not authenticated' });
            return;
        }
        const userId = req.user.uid;
        const resumeId = req.params.resumeId as string;

        if (!resumeId) {
            res.status(400).json({ message: 'Bad Request: Missing resumeId parameter' });
            return;
        }

        // Use imported db service
        const resumeRef = db.collection('resumes').doc(resumeId);
        const resumeDoc = await resumeRef.get();

        if (!resumeDoc.exists) {
            res.status(404).json({ message: 'Resume not found' });
            return;
        }

        const resumeData = resumeDoc.data() as Resume;

        // Verify ownership
        if (resumeData.userId !== userId) {
            res.status(403).json({ message: 'Forbidden: You do not own this resume' });
            return;
        }

        if (!resumeData.parsedText || resumeData.parsedText.trim() === '') {
            res.status(400).json({ message: 'Cannot analyze empty resume text' });
            return;
        }

        console.log(`[analyze]: Starting analysis for resume: ${resumeId}, User: ${userId}`);

        // --- Prepare Prompt for Gemini --- (Aligned with frontend ResumeAnalysis interface)
        const prompt = `
          Analyze the following resume text and provide feedback. Structure your response as a JSON object adhering STRICTLY to the following format:
          {
            "overallScore": <integer score 0-100>,
            "categoryScores": {
              "formatting": <integer score 0-100 for layout, readability, consistency>,
              "content": <integer score 0-100 for clarity, conciseness, grammar, spelling>,
              "keywords": <integer score 0-100 for relevance of skills and terms to common job descriptions>,
              "impact": <integer score 0-100 for showcasing achievements and quantifiable results>
            },
            "suggestions": [<array of specific, actionable suggestion strings>],
            "strengths": [<array of specific strength strings>]
          }

          Resume Text:
          --- START RESUME ---
          ${resumeData.parsedText}
          --- END RESUME ---

          Ensure your entire response is ONLY the JSON object requested, without any introductory text, code block markers (\`\`\`), or explanations.

          JSON Response:
        `;

        const result = await model.generateContent(prompt);
        const response = await result.response;
        const aiTextResponse = response.text();

        console.log(`[analyze]: Received raw response from Gemini for resume ${resumeId}.`);

        let analysisResult: ReturnType<typeof parseAnalysis>;
        try {
            analysisResult = parseAnalysis(aiTextResponse);
        } catch {
            // Parser errors can include excerpts of private resume content.
            console.error('[analyze]: Error parsing Gemini response.');
            res.status(502).json({ message: 'Invalid AI analysis response' });
            return;
        }

        // --- Update Firestore --- 
        const analysisUpdateData = {
            analysis: {
                ...analysisResult, // Spread the parsed data
                analysisTimestamp: admin.firestore.FieldValue.serverTimestamp() // Keep admin namespace
            }
        };
        // Use resumeRef obtained earlier
        const saved = await resumeRef.update(analysisUpdateData);
        console.log(`[analyze]: Analysis results updated in Firestore for resume: ${resumeId}`);

        res.status(200).json({ message: 'Resume analyzed successfully', analysis: { ...analysisResult, analysisTimestamp: analysisTime(saved.writeTime) } });

    } catch (error: unknown) {
        if (error instanceof Error) {
            console.error('[analyze]: Error during resume analysis.');
            if ((error as ApiError).message.includes('GOOGLE_API_KEY_INVALID')) {
                res.status(500).json({ message: 'Internal Server Error: Invalid Gemini API Key configured.' });
            } else if ((error as ApiError).code === 'permission-denied' || (error as ApiError).status === 'PERMISSION_DENIED') {
                res.status(500).json({ message: 'Internal Server Error: Firebase permission issue.' });
            } else {
                res.status(500).json({ message: 'Internal server error during analysis', error: (error as ApiError).message });
            }
        }
    }
};

// --- Get Uploaded Resumes Function ---
export const getUploadedResumes = async (req: CustomRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized: User not authenticated' });
            return;
        }
        const userId = req.user.uid;

        console.log(`[getResumes]: Fetching uploaded resumes for user ${userId}`);

        const resumesSnapshot = await db.collection('resumes')
            .where('userId', '==', userId)
            .get();

        if (resumesSnapshot.empty) {
            console.log(`[getResumes]: No uploaded resumes found for user ${userId}`);
            res.status(200).json({ resumes: [] }); // Return empty array, not an error
            return;
        }

        const resumes = resumesSnapshot.docs.map(doc => {
            const data = doc.data() as Resume;
            // Return only necessary fields to the frontend
            return {
                id: doc.id,
                originalFilename: data.originalFilename,
                uploadTimestamp: data.uploadTimestamp,
                overallScore: data.analysis?.overallScore, // Include score if available
                analysisTimestamp: analysisTime(data.analysis?.analysisTimestamp)
            };
        }).sort((a, b) => (b.uploadTimestamp?.seconds || 0) - (a.uploadTimestamp?.seconds || 0));

        console.log(`[getResumes]: Found ${resumes.length} uploaded resumes for user ${userId}`);
        res.status(200).json({ resumes });

    } catch (error: unknown) {
        if (error instanceof Error) {
            console.error(`[getResumes]: Error fetching uploaded resumes for user ${req.user?.uid}:`, error.message);
            if ((error as ApiError).code === 'permission-denied' || (error as ApiError).status === 'PERMISSION_DENIED') {
                res.status(500).json({ message: 'Internal Server Error: Firebase permission issue.' });
            } else {
                res.status(500).json({ message: 'Internal server error fetching uploaded resumes' });
            }
        }
    }
};

// --- Get Resume By ID Function ---
export const getResumeById = async (req: CustomRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized: User not authenticated' });
            return;
        }
        const userId = req.user.uid;
        const resumeId = req.params.id as string;

        if (!resumeId) {
            res.status(400).json({ message: 'Bad Request: Missing resume ID' });
            return;
        }

        const resumeRef = db.collection('resumes').doc(resumeId);
        const resumeDoc = await resumeRef.get();

        if (!resumeDoc.exists) {
            res.status(404).json({ message: 'Resume not found' });
            return;
        }

        const resumeData = resumeDoc.data() as Resume;

        if (resumeData.userId !== userId) {
            res.status(403).json({ message: 'Forbidden: You do not own this resume' });
            return;
        }

        res.status(200).json({ resume: { id: resumeDoc.id, ...resumeData,
            analysis: resumeData.analysis && {
                ...resumeData.analysis,
                analysisTimestamp: analysisTime(resumeData.analysis.analysisTimestamp),
            },
        } });
    } catch (error: unknown) {
        if (error instanceof Error) {
            console.error('[getResumeById]: Error fetching resume.');
            res.status(500).json({ message: 'Internal server error fetching resume' });
        }
    }
};

// --- Delete Resume Function ---
export const deleteResume = async (req: CustomRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized: User not authenticated' });
            return;
        }
        const userId = req.user.uid;
        const resumeId = req.params.id as string;

        if (!resumeId) {
            res.status(400).json({ message: 'Bad Request: Missing resume ID' });
            return;
        }

        const resumeRef = db.collection('resumes').doc(resumeId);
        const resumeDoc = await resumeRef.get();

        if (!resumeDoc.exists) {
            res.status(404).json({ message: 'Resume not found' });
            return;
        }

        const resumeData = resumeDoc.data() as Resume;

        if (resumeData.userId !== userId) {
            res.status(403).json({ message: 'Forbidden: You do not own this resume' });
            return;
        }

        await resumeRef.delete();
        console.log(`[deleteResume]: Resume ${resumeId} deleted by user ${userId}`);

        res.status(200).json({ message: 'Resume deleted successfully' });
    } catch (error: unknown) {
        if (error instanceof Error) {
            console.error('[deleteResume]: Error deleting resume.');
            res.status(500).json({ message: 'Internal server error deleting resume' });
        }
    }
};
