import { useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { ApiErrorLike, ResumeWorkspace } from "./types";
import type { Suggestion } from "./SuggestionReview";

function useRequest() {
  const request = useRef({ body: "", key: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); }
    catch (e) { setError((e as ApiErrorLike).response?.data?.message || "Request failed. Please retry."); }
    finally { setBusy(false); }
  }
  async function draft(prompt: string, facts?: string[]) {
    const body = JSON.stringify({ prompt, facts });
    if (request.current.body !== body) request.current = { body, key: crypto.randomUUID() };
    return (await api.post("/api/builder/draft", { prompt, facts, key: request.current.key })).data;
  }
  return { busy, error, run, draft };
}

type Saved = { id: string; title: string; candidateName?: string; updatedAt?: { seconds?: number; _seconds?: number } };
export function BuilderStart({ open, blank, upload }: {
  open: (id: string, format?: "pdf" | "docx") => void; blank: () => void; upload: () => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [query, setQuery] = useState("");
  const [saved, setSaved] = useState<Saved[]>();
  const { busy, error, run, draft } = useRequest();
  const filtered = saved?.filter(r => [r.title, r.candidateName].join(" ").toLowerCase().includes(query.toLowerCase()));
  return <fieldset disabled={busy} className="min-w-0 space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={blank}>Blank resume</Button>
      <Button size="sm" variant="outline" onClick={upload}>Import PDF/DOCX</Button>
      <Button size="sm" variant="secondary" onClick={() => saved ? setSaved(undefined) : run(async () => {
        setSaved((await api.get("/api/builder/workspaces")).data.workspaces);
      })}>{saved ? "Back to prompt" : "My resumes"}</Button>
    </div>
    {filtered ? <>
      <Input aria-label="Search resumes" placeholder="Search resumes" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="max-h-56 overflow-y-auto">
        {!filtered.length && <p>No matching resumes.</p>}
        {filtered.map(r => {
          const seconds = r.updatedAt?.seconds ?? r.updatedAt?._seconds;
          return <div key={r.id} className="border-b py-2 text-sm">
            <strong className="break-all">{r.title}</strong> {seconds && new Date(seconds * 1000).toLocaleDateString()}
            <div className="flex flex-wrap gap-3 py-2 text-primary">
              <button onClick={() => open(r.id)}>Open</button>
              <button onClick={() => run(async () => open((await api.post("/api/builder/workspace/" + r.id + "/duplicate")).data.resumeId))}>Duplicate</button>
              <button onClick={() => open(r.id, "pdf")}>PDF</button>
              <button onClick={() => open(r.id, "docx")}>DOCX</button>
            </div>
          </div>;
        })}
      </div>
    </> : <>
      <label htmlFor="experience-prompt" className="block font-semibold">Describe your resume</label>
      <Textarea id="experience-prompt" rows={5} maxLength={10000} placeholder="Share your role, employers, dates, accomplishments and skills." value={prompt} onChange={e => setPrompt(e.target.value)} />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={prompt.trim().length < 5} onClick={() => run(async () => open((await draft(prompt)).resumeId))}>Create draft</Button>
        <small>1 AI credit · Saved with the Modern template</small>
      </div>
    </>}
    {busy && <p role="status">Working…</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}

export function EditChat({ resume, apply, review }: {
  resume: ResumeWorkspace; apply: (source: ResumeWorkspace, next: ResumeWorkspace) => void;
  review: (suggestion: Suggestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [compact, setCompact] = useState(false);
  const { busy, error, run, draft } = useRequest();
  const layout = /\b(one|1)[ -]page\b|compact/i.test(prompt);
  const facts = [resume.summary, resume.personal.headline, ...resume.experience.map(e => e.description),
    ...resume.projects.map(p => p.description), ...resume.skills.flatMap(s => s.items.split(","))]
    .flatMap(s => s?.split("\n") ?? []).map(s => s.trim()).filter(Boolean);
  return <Dialog open={open} onOpenChange={setOpen}>
    <Button size="sm" variant="outline" onClick={() => { setOpen(true); setCompact(false); }}>AI edit</Button>
    <DialogContent className="max-h-[90dvh] w-[94vw] overflow-y-auto">
      <DialogTitle>Edit your resume</DialogTitle>
      <DialogDescription>Try “emphasize React” to build a summary from existing lines, or “make it one page” to tighten spacing.</DialogDescription>
      <Textarea aria-label="Edit instruction" value={prompt} onChange={e => { setPrompt(e.target.value); setCompact(false); }} />
      {compact ? <>
        <p>Margin {resume.customization.pageMargin} → 24 px · Line height {resume.customization.lineHeight} → 1.2 · Section gap {resume.customization.sectionGap} → 0.6 em. Check the PDF page count. Long resumes may still span pages.</p>
        <Button onClick={() => {
          apply(resume, { ...resume, customization: { ...resume.customization, pageMargin: 24, lineHeight: 1.2, sectionGap: 0.6 } });
          setOpen(false);
        }}>Apply layout</Button>
      </> : <Button disabled={busy || prompt.trim().length < 5 || (!layout && !facts.length)} onClick={() => {
        if (layout) { setCompact(true); return; }
        void run(async () => {
          const { suggestion } = await draft(prompt, facts);
          setOpen(false);
          review({ field: "summary", original: resume.summary, draft: suggestion,
            apply: summary => apply(resume, { ...resume, summary }) });
        });
      }}>{busy ? "Preparing…" : layout ? "Review layout · Free" : "Review summary · 1 AI credit"}</Button>}
      {error && <p role="alert">{error}</p>}
    </DialogContent>
  </Dialog>;
}

export function PaperPreview({ width, children }: { width: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setZoom(Math.min(1, entry.contentRect.width / width));
    });
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [width]);
  return <div ref={box}><div className="mx-auto" style={{ width, zoom }}>{children}</div></div>;
}
