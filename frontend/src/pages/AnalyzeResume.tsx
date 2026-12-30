import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { isAxiosError } from "axios";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResumeScoreCard } from "@/components/ResumeScoreCard";
import { Award, BarChart4, CheckCircle2, Lightbulb, Upload } from "lucide-react";
import api from "@/lib/api";

interface ResumeAnalysis {
  overallScore: number;
  categoryScores: {
    formatting: number;
    content: number;
    keywords: number;
    impact: number;
    [key: string]: number;
  };
  suggestions: string[];
  strengths: string[];
  analysisTimestamp?: string | null;
  jobKey?: string;
}



type Source = { kind: "upload" | "workspace"; id: string };
type Job = {
  state: "uploaded" | "analyzing" | "saving" | "complete" | "failed" | "cancelled";
  source?: Source;
  analysis?: ResumeAnalysis;
};
type Selection = { key: string; file?: File; source?: Source };
const endpoint = (key: string) => "/api/resumes/jobs/" + encodeURIComponent(key);
const message = (error: unknown) => isAxiosError(error) && error.response?.data?.message ||
  "The request did not finish. Retry to check the saved job.";

export default function AnalyzeResume() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const key = params.get("job");
  const uploadedId = params.get("uploadedId");
  const [options, setOptions] = useState<(Source & { label: string })[]>([]);
  const [listError, setListError] = useState(false);
  const [analysisResult, setResult] = useState<ResumeAnalysis>();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [copying, setCopying] = useState(false);
  const selection = useRef<Selection | null>(null);
  const active = useRef<AbortController | null>(null);

  const loadChoices = useCallback(async () => {
    setListError(false);
    try {
      const [drafts, uploads] = await Promise.all([
        api.get<{ workspaces: {id: string; title: string}[] }>("/api/builder/workspaces"),
        api.get<{ resumes: {id: string; originalFilename: string}[] }>("/api/resumes"),
      ]);
      setOptions([
        ...drafts.data.workspaces.map(d => ({ kind: "workspace" as const, id: d.id, label: d.title || "Untitled draft" })),
        ...uploads.data.resumes.map(d => ({ kind: "upload" as const, id: d.id, label: d.originalFilename || "Uploaded resume" })),
      ]);
    } catch { setListError(true); }
  }, []);

  useEffect(() => { void loadChoices(); }, [loadChoices]);

  const run = useCallback(async (item: Selection, resumeOnly = false) => {
    if (active.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    selection.current = item;
    setResult(undefined);
    setError("");
    const path = endpoint(item.key);
    try {
      let job: Job | undefined;
      if (resumeOnly) {
        setProgress("Checking saved progress…");
        job = (await api.get<Job>(path, { signal })).data;
        if (job.source) item.source = job.source;
      } else {
        if (item.file && !item.source) {
          const form = new FormData();
          form.append("resumeFile", item.file);
          form.append("analysisKey", item.key);
          setProgress("Uploading…");
          const upload = await api.post("/api/resumes/upload", form, {
            signal, headers: { "Content-Type": "multipart/form-data" },
            onUploadProgress: ({ progress }) => {
              if (!signal.aborted && !item.source && progress !== undefined) {
                setProgress(progress === 1 ? "Extracting resume text…" : "Uploading " + Math.floor(progress * 100) + "%");
              }
            },
          });
          item.source = { kind: "upload", id: upload.data.resumeId };
          delete item.file;
        }
        if (signal.aborted) return;
        setProgress("Analyzing and saving your resume…");
        job = (await api.post<Job>(path, { source: item.source }, { signal })).data;
      }
      while (!signal.aborted && job.state === "analyzing") {
        setProgress("Analysis in progress…");
        await new Promise(resolve => setTimeout(resolve, 3000));
        job = (await api.get<Job>(path, { signal })).data;
      }
      if (signal.aborted) return;
      if (job.analysis) setResult(job.analysis);
      else if (job.state === "cancelled") {
        selection.current = null;
        setError("Analysis cancelled.");
      } else setError(job.state === "saving" ? "Your analysis is ready to save. Retry saving." :
        job.state === "uploaded" ? "Your upload is saved. Continue analysis." : "Analysis interrupted. Retry this step.");
    } catch (e) {
      if (!signal.aborted) {
        if (isAxiosError(e) && e.response?.status === 404 && !item.source && !item.file) {
          selection.current = null;
          setError("No saved upload found. Select the file again.");
        } else setError(message(e));
      }
    } finally {
      if (active.current === controller) { active.current = null; setProgress(""); }
    }
  }, []);

  useEffect(() => {
    if (key && selection.current?.key !== key) {
      void run({ key }, true);
    } else if (!key && uploadedId) {
      const controller = new AbortController();
      api.get("/api/resumes/" + encodeURIComponent(uploadedId), { signal: controller.signal })
        .then(({ data }) => {
          if (data.resume.analysis) setResult(data.resume.analysis);
          else setError("Select this upload below to start its first analysis.");
        }).catch(() => { if (!controller.signal.aborted) setError("Could not open this resume."); });
      return () => controller.abort();
    }
  }, [key, uploadedId, run]);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
    selection.current = null;
  }, []);

  function start(input: File | Source) {
    if (active.current) return;
    if (input instanceof File && (!/\.(pdf|docx)$/i.test(input.name) || !input.size || input.size > 10 * 1024 * 1024)) {
      selection.current = null;
      setError("Choose a non-empty PDF or DOCX up to 10 MB.");
      return;
    }
    const next = crypto.randomUUID();
    setParams({ job: next }, { replace: true });
    void run({ key: next, ...(input instanceof File ? { file: input } : { source: input }) });
  }

  async function cancel() {
    const item = selection.current;
    if (!item) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setProgress("Cancelling…");
    try {
      const { data } = await api.delete<Job>(endpoint(item.key), { signal: controller.signal });
      if (data.analysis) setResult(data.analysis);
      else {
        selection.current = null;
        setParams({}, { replace: true });
        setError("Cancelled. No analysis credit used.");
        void loadChoices();
      }
    } catch {
      selection.current = null;
      setError("Cancellation not confirmed. Reload to check status.");
    } finally { if (active.current === controller) { active.current = null; setProgress(""); } }
  }

  async function openCopy() {
    const copyKey = key ?? analysisResult?.jobKey;
    if (!copyKey || copying) return;
    setCopying(true);
    setError("");
    try {
      const { data } = await api.post(endpoint(copyKey) + "/copy");
      navigate("/dashboard/builder?id=" + encodeURIComponent(data.resumeId));
    } catch (e) { setError(message(e)); }
    finally { setCopying(false); }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-6 sm:px-4">
      <h1 className="text-3xl font-bold tracking-tight">ATS Score &amp; AI Analysis</h1>
      {!analysisResult && <Card>
        <CardHeader>
          <CardTitle>Choose a resume</CardTitle>
          <CardDescription id="analysis-cost">PDF or DOCX · Up to 10 MB. Selecting a file or saved resume starts analysis immediately. One credit per successful analysis. Reopening a result is free.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {progress ? <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status">{progress}</p>
            <Button variant="outline" onClick={cancel} disabled={progress === "Cancelling…"}>Cancel</Button>
          </div> : <>
            <label className="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed p-8 text-center hover:bg-muted focus-within:ring-2"
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) start(file); }}>
              <Upload className="mb-3 text-primary" />Drop a resume or choose a file
              <input className="sr-only" aria-describedby="analysis-cost" type="file" accept=".pdf,.docx"
                onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) start(file); }} />
            </label>
            {!!options.length && <select className="w-full rounded-md border bg-background p-3" aria-label="Saved resume" aria-describedby="analysis-cost"
              value="" onChange={e => { const choice = options[Number(e.target.value)]; if (choice) start({ kind: choice.kind, id: choice.id }); }}>
              <option disabled value="">Choose a saved resume</option>
              {options.map((o, i) => <option key={o.kind + o.id} value={i}>{o.kind === "upload" ? "Upload" : "Draft"} · {o.label}</option>)}
            </select>}
            {listError && <Button variant="outline" onClick={loadChoices}>Reload saved resumes</Button>}
          </>}
        </CardContent>
      </Card>}
      {error && <div role="alert" className="space-y-3 rounded-xl border p-4">
        <p>{error}</p>
        {!analysisResult && selection.current && !progress &&
          <Button onClick={() => { if (selection.current) void run(selection.current); }}>Retry this step</Button>}
      </div>}
          {analysisResult && (
            <div className="space-y-10 animate-fade-in">
              {/* Overall Score */}
              <Card className="overflow-hidden shadow-sm border-border bg-card">
                <CardHeader className="pb-2 border-b border-border bg-secondary">
                  <CardTitle className="flex items-center gap-2 text-foreground">
                    <BarChart4 className="h-5 w-5 text-primary" />
                    Overall Resume Score
                  </CardTitle>
                  <CardDescription className="text-muted-foreground">
                    An estimate based on formatting, content, keywords and impact. This is not a hiring prediction.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-4 sm:pt-6">
                  <div className="flex flex-col md:flex-row items-center justify-center gap-4 sm:gap-6 md:gap-8">
                    <div className="relative">
                      <div className="w-36 h-36 sm:w-44 sm:h-44 md:w-52 md:h-52 relative">
                        {/* Background circle */}
                        <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                          <circle
                            cx="60"
                            cy="60"
                            r="54"
                            fill="none"
                            stroke="hsl(var(--border))"
                            strokeWidth="10"
                          />
                          {/* Progress circle */}
                          <circle
                            cx="60"
                            cy="60"
                            r="54"
                            fill="none"
                            stroke="hsl(var(--primary))"
                            strokeWidth="10"
                            strokeLinecap="round"
                            strokeDasharray={2 * Math.PI * 54}
                            strokeDashoffset={2 * Math.PI * 54 * (1 - analysisResult.overallScore / 100)}
                            className="transition-all duration-1000 ease-out"
                          />
                        </svg>

                        {/* Score text in the center */}
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground">
                            {analysisResult.overallScore}%
                          </span>
                          <span className="text-xs sm:text-sm text-muted-foreground mt-1">Overall Score</span>
                        </div>
                      </div>
                    </div>

                    <div className="max-w-md">
                      <h3 className="text-2xl font-bold mb-4 text-foreground font-heading">Score Summary</h3>
                      <div className="p-5 rounded-xl mb-4 bg-gradient-to-br from-violet-500/10 to-blue-500/10 border border-violet-500/20">
                        <div className="flex items-start gap-3">
                          <CheckCircle2 className="h-6 w-6 text-violet-500 mt-0.5" />
                          <div>
                            <p className="font-semibold mb-1 text-foreground text-lg">
                              {analysisResult.overallScore >= 80 ? 'Your resume is quite strong!' :
                                analysisResult.overallScore >= 60 ? 'Your resume is on the right track' :
                                  'Your resume needs improvement'}
                            </p>
                            <p className="text-sm text-muted-foreground leading-relaxed">
                              {analysisResult.overallScore >= 80 ? 'Review the category estimates and check every suggested change against your experience.' :
                                analysisResult.overallScore >= 60 ? 'Your resume has solid elements but could use improvement in some areas to stand out more.' :
                                  'Start with one suggestion that reflects your actual work.'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="text-sm text-muted-foreground">
                        {analysisResult.analysisTimestamp && Number.isFinite(Date.parse(analysisResult.analysisTimestamp)) ? (
                          <p>Analysis performed {new Date(analysisResult.analysisTimestamp).toLocaleString()}</p>
                        ) : <p>Analysis date unavailable</p>}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Category Scores */}
              <div>
                <h2 className="text-xl sm:text-2xl font-semibold mb-3 sm:mb-5 pl-1 border-l-4 border-primary pl-3 text-foreground">Category Breakdown</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <ResumeScoreCard
                    category="Formatting"
                    score={analysisResult?.categoryScores?.formatting || 0}
                    color="hsl(var(--primary))"
                  />
                  <ResumeScoreCard
                    category="Content Quality"
                    score={analysisResult?.categoryScores?.content || 0}
                    color="hsl(var(--primary))"
                  />
                  <ResumeScoreCard
                    category="Keywords"
                    score={analysisResult?.categoryScores?.keywords || 0}
                    color="hsl(var(--primary))"
                  />
                  <ResumeScoreCard
                    category="Impact"
                    score={analysisResult?.categoryScores?.impact || 0}
                    color="hsl(var(--primary))"
                  />
                </div>
              </div>

              {/* Two column layout for suggestions and strengths */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Suggestions */}
                <Card className="shadow-sm border-border h-full bg-card">
                  <CardHeader className="border-b border-border bg-secondary">
                    <CardTitle className="flex items-center gap-2 text-foreground">
                      <Lightbulb className="h-5 w-5 text-primary" />
                      Areas for Improvement
                    </CardTitle>
                    <CardDescription className="text-muted-foreground">
                      Actionable suggestions to enhance your resume
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-6">
                    <ul className="space-y-4">
                      {analysisResult?.suggestions?.map((suggestion, index) => (
                        <li key={index} className="flex items-start p-3 rounded-lg transition-all duration-200 hover:bg-secondary">
                          <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-secondary text-primary text-sm font-medium mr-3 mt-0.5 flex-shrink-0">
                            {index + 1}
                          </span>
                          <span className="text-muted-foreground">{suggestion}</span>
                        </li>
                      )) || <li className="p-3 text-muted-foreground">No suggestions available.</li>}
                    </ul>
                  </CardContent>
                </Card>

                {/* Strengths */}
                <Card className="shadow-sm border-border h-full bg-card">
                  <CardHeader className="border-b border-border bg-secondary">
                    <CardTitle className="flex items-center gap-2 text-foreground">
                      <Award className="h-5 w-5 text-primary" />
                      Resume Strengths
                    </CardTitle>
                    <CardDescription className="text-muted-foreground">
                      Areas where your resume performs well
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="pt-6">
                    <ul className="space-y-4">
                      {analysisResult?.strengths?.map((strength, index) => (
                        <li key={index} className="flex items-start p-3 rounded-lg transition-all duration-200 hover:bg-secondary">
                          <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-secondary text-primary text-sm font-bold mr-3 mt-0.5 flex-shrink-0">
                            ✓
                          </span>
                          <span className="text-muted-foreground">{strength}</span>
                        </li>
                      )) || <li className="p-3 text-muted-foreground">No strengths highlighted.</li>}
                    </ul>
                  </CardContent>
                </Card>
              </div>


      <div className="flex flex-wrap gap-3">
        <Button variant="outline" disabled={copying} onClick={() => {
          setParams({}, { replace: true }); selection.current = null; setResult(undefined); setError(""); void loadChoices();
        }}>Analyze Another</Button>
        {(key || analysisResult.jobKey) && <Button disabled={copying} onClick={openCopy}>{copying ? "Opening…" : "Apply improvements in a copy"}</Button>}
      </div>
      </div>)}
    </div>
  );
}
