import { z } from 'zod';
import type { ResumeInputData } from './generated-resume.model';

const text = z.string().trim().min(1).max(2000);
const optional = z.string().trim().max(2000).optional();
const lines = z.array(text).max(100);

export const resumeInput = z.object({
    personalInfo: z.object({
        name: text, email: z.string().trim().max(254).pipe(z.email()),
        phone: optional, linkedin: optional, portfolio: optional, address: optional,
    }),
    summary: z.string().trim().max(6000).optional(),
    education: z.array(z.object({
        institution: text, degree: text, fieldOfStudy: optional,
        startDate: optional, endDate: optional, details: lines.optional(),
    })).max(50),
    experience: z.array(z.object({
        jobTitle: text, company: text, location: optional,
        startDate: text, endDate: text, responsibilities: lines,
    })).max(50),
    skills: z.array(z.object({ category: optional, items: lines })).max(50),
    certifications: z.array(z.object({
        name: text, issuingOrganization: optional, dateObtained: optional,
    })).max(50).optional(),
    projects: z.array(z.object({
        name: text, description: text, technologies: lines.optional(), link: optional,
    })).max(50).optional(),
    targetJobRole: optional,
    targetJobDescription: z.string().trim().max(30000).optional(),
}).refine(value => Buffer.byteLength(JSON.stringify(value)) <= 100000) satisfies z.ZodType<ResumeInputData>;

const score = z.number().int().min(0).max(100);
export const analysis = z.object({
    overallScore: score,
    categoryScores: z.object({ formatting: score, content: score, keywords: score, impact: score }),
    suggestions: lines,
    strengths: lines,
});

export function parseAnalysis(raw: string) {
    if (raw.length > 100000) throw new Error('Analysis too large');
    const json = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return analysis.parse(JSON.parse(json));
}
