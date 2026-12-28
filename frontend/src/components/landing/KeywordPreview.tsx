import { useState } from 'react';
import { keywordCheck } from '@/lib/keywordCheck';
import { Button } from '@/components/ui/button';

export function KeywordPreview() {
  const [job, setJob] = useState('');
  const [resume, setResume] = useState('');
  const result = job.trim() && resume.trim() ? keywordCheck(job, resume) : null;
  const style = 'mt-2 block w-full rounded-xl border bg-background p-4 font-normal';
  return (
    <section id="compare" className="mx-auto w-full max-w-4xl scroll-mt-24 px-6 py-14">
      <h2 className="text-3xl font-bold">Compare your resume with a job</h2>
      <p className="my-4 text-muted-foreground">No sign-in needed. This word check runs in your browser. It compares exact terms and does not predict an ATS score.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="font-semibold">Job description
          <textarea className={style} rows={5} maxLength={20000} spellCheck={false} placeholder="Paste the job requirements" value={job} onChange={e => setJob(e.target.value)} />
        </label>
        <label className="font-semibold">Resume text
          <textarea className={style} rows={5} maxLength={20000} spellCheck={false} placeholder="Paste your skills and experience" value={resume} onChange={e => setResume(e.target.value)} />
        </label>
      </div>
      <div className="my-4 flex gap-3">
        {!job && !resume && <Button onClick={() => {
          setJob('React, TypeScript, Node.js and PostgreSQL');
          setResume('Built a dashboard with React and TypeScript');
        }}>Try an example</Button>}
        <Button variant="outline" disabled={!job && !resume} onClick={() => { setJob(''); setResume(''); }}>Clear both</Button>
      </div>
      <div aria-live="polite" className="break-words">
        {result && <>
          <p><strong>Found ({result.matched.length})</strong> {result.matched.slice(0, 20).join(', ')}</p>
          <p><strong>Not found ({result.missing.length})</strong> {result.missing.slice(0, 20).join(', ')}</p>
          <p className="mt-2 text-sm text-muted-foreground">Showing up to 20 terms per group. Only add skills you can demonstrate.</p>
        </>}
      </div>
    </section>
  );
}
