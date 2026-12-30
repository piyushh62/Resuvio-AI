import { parseAnalysis, resumeInput } from '../models/resume-validation';

const input = {
    personalInfo: { name: ' Asha Patel ', email: 'asha@example.test' },
    education: [], experience: [], skills: [{ items: ['TypeScript'] }],
};

it('accepts entry-level resumes and keeps only declared fields', () => {
    const result = resumeInput.parse({ ...input, userId: 'unexpected' });
    expect(result).toEqual({ ...input, personalInfo: { ...input.personalInfo, name: 'Asha Patel' } });
});

it.each([
    { personalInfo: { name: ' ', email: 'asha@example.test' } },
    { personalInfo: { name: 'Asha', email: 'bad' } },
    { skills: [{ items: 'JS' }] },
    { education: [{ degree: 'BSc', institution: 'College', details: [42] }] },
    { experience: [{ company: 'Example', jobTitle: 'Engineer', startDate: '2025', endDate: 'Present', responsibilities: {} }] },
    { projects: [{ name: 'Example', description: 'Demo', technologies: 'TS' }] },
    { certifications: [null] },
    { skills: [{ items: Array(60).fill('a'.repeat(2000)) }] },
])('rejects invalid resume input %#', invalid => {
    expect(resumeInput.safeParse({ ...input, ...invalid }).success).toBe(false);
});

const result = {
    overallScore: 80, categoryScores: { content: 100, keywords: 0, impact: 50, formatting: 75 },
    strengths: ['Clear layout'], suggestions: [],
};

it('parses plain and fenced reports and strips unrequested model fields', () => {
    expect(parseAnalysis(JSON.stringify(result))).toEqual(result);
    const json = JSON.stringify({ ...result, analysisTimestamp: 'untrusted' });
    expect(parseAnalysis('```json\n' + json + '\n```')).toEqual(result);
});

it.each([
    { overallScore: 101 }, { overallScore: -1 }, { overallScore: 0.1 }, { overallScore: '80' },
    { categoryScores: {} }, { categoryScores: { ...result.categoryScores, impact: 110 } },
    { suggestions: [null] }, { strengths: [' '] }, { strengths: undefined },
])('rejects malformed analysis %#', invalid => {
    expect(() => parseAnalysis(JSON.stringify({ ...result, ...invalid }))).toThrow();
});
