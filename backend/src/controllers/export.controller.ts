import { Request, Response } from 'express';
import admin from 'firebase-admin';
import puppeteer from 'puppeteer';
import {
    Document,
    Packer,
    Paragraph,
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
                        format: req.body.paper === 'Letter' ? 'Letter' : 'A4',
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
            
            const personal = workspaceData.personal || {};
            const join = (...parts: unknown[]) => parts.filter(v => typeof v === 'string' && v.trim()).join(' | ');
            const children: Paragraph[] = [];
            if (personal.name) children.push(new Paragraph({
                text: personal.name, heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER,
            }));
            const line = (text: string) => {
                if (text) for (const part of text.split('\n').filter(Boolean)) children.push(new Paragraph(part));
            };
            line(personal.headline);
            line(join(personal.email, personal.phone, personal.location, ...(personal.links || [])));
            const sections: Record<string, [string, string[]]> = {
                summary: ['Summary', [workspaceData.summary]],
                experience: ['Experience', (workspaceData.experience || []).flatMap((e: Record<string, string>) =>
                    [join(e.jobTitle, e.company), join(e.dates, e.location, e.employmentType), e.description])],
                education: ['Education', (workspaceData.education || []).flatMap((e: Record<string, string>) =>
                    [join(e.degree, e.institution), join(e.dates, e.gpa, e.honors), e.description])],
                skills: ['Skills', (workspaceData.skills || []).map((e: Record<string, string>) => join(e.category, e.items))],
                projects: ['Projects', (workspaceData.projects || []).flatMap((e: Record<string, string>) =>
                    [join(e.name, e.role, e.technologies, e.link), e.description])],
                certifications: ['Certifications', (workspaceData.certifications || []).map((e: Record<string, string>) =>
                    join(e.name, e.issuer, e.date))],
            };
            for (const id of workspaceData.sections || Object.keys(sections)) {
                const extra = workspaceData.extras?.[id];
                const [title, lines] = sections[id] ?? [extra?.title, [extra?.content]];
                if (!title || !lines.some(Boolean)) continue;
                children.push(new Paragraph({ text: title, heading: HeadingLevel.HEADING_2 }));
                lines.forEach(line);
            }
            const size = req.body.paper === 'Letter' ? { width: 12240, height: 15840 } : { width: 11906, height: 16838 };
            const doc = new Document({ sections: [{ properties: { page: { size } }, children }] });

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
