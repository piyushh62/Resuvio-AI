import { useState } from 'react';
import { keywordCheck, keywordLines } from '@/lib/keywordCheck';
import { Button } from '@/components/ui/button';

function SourceLines({ label, text, term }: { label: string; text: string; term: string }) {
  const lines = keywordLines(text, term);
  return (
    <div className="min-w-0 rounded-xl border bg-background p-4">
      <h4 className="font-semibold">{label}</h4>
      {lines.map(line => (
        <div key={line.number} className="mt-3 text-sm">
          <span className="text-xs font-medium text-muted-foreground">Line {line.number}</span>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {line.before}<mark className="rounded bg-violet-100 px-0.5 font-semibold text-violet-950 dark:bg-violet-900 dark:text-violet-50">{line.match}</mark>{line.after}
          </p>
        </div>
      ))}
      {!lines.length && <p className="mt-3 text-sm">No exact match. Check for alternate wording. Only add this term if you can give a real example.</p>}
    </div>
  );
}

export function KeywordPreview() {
  const [job, setJob] = useState('');
  const [resume, setResume] = useState('');
  const [selected, setSelected] = useState('');
  const result = job.trim() && resume.trim() ? keywordCheck(job, resume) : null;
  const style = 'mt-2 block w-full rounded-xl border bg-background p-4 font-normal';
  return (
    <section id="compare" className="mx-auto w-full max-w-4xl scroll-mt-24 px-6 py-14">
      <h2 className="text-3xl font-bold">Compare your resume with a job</h2>
      <p className="my-4 text-muted-foreground">No sign-in needed. This word check runs in your browser. It compares exact terms and does not predict an ATS score.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="font-semibold">Job description
          <textarea className={style} rows={5} maxLength={20000} spellCheck={false} placeholder="Paste the job requirements" value={job} onChange={e => { setJob(e.target.value); setSelected(''); }} />
        </label>
        <label className="font-semibold">Resume text
          <textarea className={style} rows={5} maxLength={20000} spellCheck={false} placeholder="Paste your skills and experience" value={resume} onChange={e => { setResume(e.target.value); setSelected(''); }} />
        </label>
      </div>
      <div className="my-4 flex gap-3">
        {!job && !resume && <Button onClick={() => {
          setJob('React, TypeScript, Node.js and PostgreSQL');
          setResume('Built a dashboard with React and TypeScript');
        }}>Try an example</Button>}
        <Button variant="outline" disabled={!job && !resume} onClick={() => { setJob(''); setResume(''); setSelected(''); }}>Clear both</Button>
      </div>
      <p className="sr-only" role="status">
        {result && (selected ? `Showing context for ${selected}` :
          `${result.matched.length} terms found, ${result.missing.length} not found`)}
      </p>
      {result && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {result.matched.length + result.missing.length === 0
              ? 'Add more specific requirements to compare.'
              : 'Choose a term to compare the original lines. Showing up to 20 terms per group.'}
          </p>
          {[{ title: 'Found', terms: result.matched }, { title: 'Not found', terms: result.missing }].map(group => (
            <div key={group.title} role="group" aria-label={group.title}>
              <h3 className="font-semibold">{group.title} ({group.terms.length})</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {group.terms.slice(0, 20).map(term => (
                  <button key={term} type="button" aria-pressed={selected === term}
                    onClick={() => setSelected(selected === term ? '' : term)}
                    className="max-w-full rounded-lg border px-3 py-2 text-sm font-medium [overflow-wrap:anywhere] hover:border-primary focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                    {term}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {selected && (
            <section aria-label="Keyword context" className="rounded-2xl bg-muted/50 p-4">
              <h3 className="font-semibold [overflow-wrap:anywhere]">Where “{selected}” appears</h3>
              <p className="mb-3 text-sm text-muted-foreground">First three matching lines in each text. Check whether your resume explains how you used the skill.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <SourceLines label="Job description" text={job} term={selected} />
                <SourceLines label="Resume" text={resume} term={selected} />
              </div>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
