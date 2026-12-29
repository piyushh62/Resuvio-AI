import admin from 'firebase-admin';

export interface CreditUsage {
    userId: string;
    feature: string;           // e.g., 'resumeAnalysis', 'coverLetter', 'jobMatch', 'aiAssist', 'pdfDownload'
    used: number;              // How many times used this cycle
    limit: number;             // Monthly limit based on plan
    resetDate: admin.firestore.Timestamp; // When credits reset
    plan: 'seeker' | 'hustler' | 'closer'; // Current plan
}

// Public usage clients display this sentinel as unlimited.
export const UNLIMITED = 999;

// Default credit limits per plan per feature
export const CREDIT_LIMITS: Record<string, Record<string, number>> = {
    seeker: {
        resumeAnalysis: 3,
        jobMatch: 3,
        coverLetter: 2,
        aiAssist: 5,
        pdfDownload: 3,
    },
    hustler: {
        resumeAnalysis: UNLIMITED,
        jobMatch: 20,
        coverLetter: 10,
        aiAssist: 50,
        pdfDownload: UNLIMITED,
    },
    closer: {
        resumeAnalysis: UNLIMITED,
        jobMatch: UNLIMITED,
        coverLetter: UNLIMITED,
        aiAssist: UNLIMITED,
        pdfDownload: UNLIMITED,
    },
};

export function effectivePlan(user?: admin.firestore.DocumentData): CreditUsage['plan'] {
    const plan = user?.plan;
    if (plan !== 'hustler' && plan !== 'closer') return 'seeker';
    return user?.planExpiresAt?.toMillis?.() > Date.now() ? plan : 'seeker';
}

// Human-readable feature names
export const FEATURE_LABELS: Record<string, string> = {
    resumeAnalysis: 'Resume Analysis',
    jobMatch: 'Job Match',
    coverLetter: 'Cover Letter',
    aiAssist: 'AI Assist',
    pdfDownload: 'PDF Downloads',
};
