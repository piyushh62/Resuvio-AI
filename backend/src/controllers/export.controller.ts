import { Request, Response } from 'express';
import admin from 'firebase-admin';
import puppeteer from 'puppeteer';
import {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    AlignmentType
} from 'docx';

export interface CustomRequest extends Request {
    user?: admin.auth.DecodedIdToken;
}

export function isAllowedResource(url: string): boolean {
    return url === 'about:blank'
        || url.startsWith('data:')
        || url.startsWith('https://fonts.googleapis.com/')
        || url.startsWith('https://fonts.gstatic.com/');
}

// One Chromium process at a time per API worker. Never queue resume HTML in memory.
let renderingPdf = false;

export const exportResume = async (req: CustomRequest, res: Response): Promise<void> => {
    try {
        if (!req.user) {
            res.status(401).json({ message: 'Unauthorized' });
            return;
        }

        const { format, html, workspaceData, title } = req.body;

        if (!format || (format !== 'pdf' && format !== 'docx')) {
            res.status(400).json({ message: 'Invalid format. Must be pdf or docx' });
            return;
        }

        const fileName = (title || 'resume').replace(/[^a-zA-Z0-9_-]/g, '_');

        if (format === 'pdf') {
            if (!html) {
                res.status(400).json({ message: 'HTML content required for PDF export' });
                return;
            }

            console.log(`[export]: Generating PDF for ${req.user.uid}`);
            
            if (renderingPdf) {
                res.setHeader('Retry-After', '5');
                res.status(503).json({ message: 'PDF renderer busy. Please retry shortly.' });
                return;
            }

            renderingPdf = true;
            let pdfBuffer: Uint8Array;
            try {
                const browser = await puppeteer.launch({
                    headless: true,
                    args: ['--no-sandbox', '--disable-setuid-sandbox']
                });
                // The HTML comes from the client: no scripts, and no requests
                // to anything except inline data and Google Fonts.
                try {
                    const page = await browser.newPage();
                    await page.setJavaScriptEnabled(false);
                    await page.setRequestInterception(true);
                    page.on('request', request => {
                        void (isAllowedResource(request.url()) ? request.continue() : request.abort());
                    });
                    await page.setContent(html, { waitUntil: 'load', timeout: 15_000 });
                    // Web fonts start loading after 'load'. Without them the text can print blank.
                    await page.waitForNetworkIdle({ idleTime: 500, timeout: 10_000 });
                    pdfBuffer = await page.pdf({
                        format: 'A4',
                        printBackground: true,
                        margin: { top: '0', right: '0', bottom: '0', left: '0' }
                    });
                } finally {
                    await browser.close();
                }
            } finally {
                renderingPdf = false;
            }

            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${fileName}.pdf"`);
            res.send(Buffer.from(pdfBuffer));

        } else if (format === 'docx') {
            if (!workspaceData) {
                res.status(400).json({ message: 'workspaceData required for DOCX export' });
                return;
            }

            console.log(`[export]: Generating DOCX for ${req.user.uid}`);
            
            // Extract personal info
            const personal = workspaceData.personal || {};
            const contactText = [personal.email, personal.phone, personal.location]
                .filter(Boolean)
                .join(' | ');

            // Create document
            const doc = new Document({
                sections: [
                    {
                        properties: {},
                        children: [
                            new Paragraph({
                                text: personal.name || 'Name',
                                heading: HeadingLevel.HEADING_1,
                                alignment: AlignmentType.CENTER,
                            }),
                            new Paragraph({
                                text: personal.headline || '',
                                alignment: AlignmentType.CENTER,
                                spacing: { after: 200 }
                            }),
                            new Paragraph({
                                text: contactText,
                                alignment: AlignmentType.CENTER,
                                spacing: { after: 400 }
                            }),
                            
                            ...(workspaceData.summary ? [
                                new Paragraph({
                                    text: "Professional Summary",
                                    heading: HeadingLevel.HEADING_2,
                                    spacing: { before: 200, after: 100 }
                                }),
                                new Paragraph({
                                    text: workspaceData.summary,
                                    spacing: { after: 200 }
                                })
                            ] : []),
                            
                            ...(workspaceData.experience && workspaceData.experience.length > 0 ? [
                                new Paragraph({
                                    text: "Experience",
                                    heading: HeadingLevel.HEADING_2,
                                    spacing: { before: 200, after: 100 }
                                }),
                                ...workspaceData.experience.flatMap((exp: any) => [
                                    new Paragraph({
                                        children: [
                                            new TextRun({ text: exp.jobTitle, bold: true }),
                                            new TextRun({ text: ` at ${exp.company}` }),
                                        ],
                                        spacing: { before: 100 }
                                    }),
                                    new Paragraph({
                                        children: [
                                            new TextRun({ text: `${exp.dates} | ${exp.location}`, italics: true })
                                        ]
                                    }),
                                    new Paragraph({
                                        text: exp.description,
                                        spacing: { after: 100 }
                                    })
                                ])
                            ] : []),

                            ...(workspaceData.education && workspaceData.education.length > 0 ? [
                                new Paragraph({
                                    text: "Education",
                                    heading: HeadingLevel.HEADING_2,
                                    spacing: { before: 200, after: 100 }
                                }),
                                ...workspaceData.education.flatMap((edu: any) => [
                                    new Paragraph({
                                        children: [
                                            new TextRun({ text: edu.degree, bold: true }),
                                            new TextRun({ text: ` - ${edu.institution}` }),
                                        ],
                                        spacing: { before: 100 }
                                    }),
                                    new Paragraph({
                                        children: [
                                            new TextRun({ text: edu.dates, italics: true })
                                        ],
                                        spacing: { after: 100 }
                                    })
                                ])
                            ] : []),
                            
                            ...(workspaceData.skills && workspaceData.skills.length > 0 ? [
                                new Paragraph({
                                    text: "Skills",
                                    heading: HeadingLevel.HEADING_2,
                                    spacing: { before: 200, after: 100 }
                                }),
                                ...workspaceData.skills.map((skill: any) => new Paragraph({
                                    children: [
                                        new TextRun({ text: `${skill.category}: `, bold: true }),
                                        new TextRun({ text: skill.items }),
                                    ]
                                }))
                            ] : [])
                        ],
                    },
                ],
            });

            const docxBuffer = await Packer.toBuffer(doc);

            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
            res.setHeader('Content-Disposition', `attachment; filename="${fileName}.docx"`);
            res.send(Buffer.from(docxBuffer));
        }

    } catch (error: unknown) {
        console.error('[export]: Export error:', error);
        res.status(500).json({ message: 'Internal server error during export' });
    }
};
