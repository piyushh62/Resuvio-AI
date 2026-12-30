import { useState } from "react";
import { addedNumbers } from "@/lib/reviewNumbers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export interface Suggestion {
  field: string;
  original: string;
  draft: string;
  apply: (text: string) => void;
}

export function SuggestionReview({ suggestion, dismiss }: { suggestion: Suggestion; dismiss: () => void }) {
  const [draft, setDraft] = useState(suggestion.draft);
  const [confirmed, setConfirmed] = useState(false);
  const numbers = addedNumbers(suggestion.original, draft);
  const needsReview = numbers.length > 0 && !confirmed;

  return (
    <Dialog open onOpenChange={open => { if (!open) dismiss(); }}>
      <DialogContent className="max-h-[90dvh] w-[94vw] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Review your {suggestion.field}</DialogTitle>
          <DialogDescription>Check the facts and edit the suggestion before applying it.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-2 text-sm font-semibold">Original</h3>
            <p className="whitespace-pre-wrap break-words rounded-lg bg-muted p-3 text-sm">
              {suggestion.original || "This field was empty."}
            </p>
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold" htmlFor="suggestion-draft">AI suggestion</label>
            <Textarea id="suggestion-draft" value={draft} rows={7}
              onChange={event => { setDraft(event.target.value); setConfirmed(false); }} />
          </div>
        </div>
        {numbers.length > 0 && (
          <div className="rounded-lg border border-amber-500/60 p-3 text-sm">
            <p aria-live="polite" className="break-words">Numbers absent from the original field: {numbers.join(", ")}</p>
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
              I verified these numbers
            </label>
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={dismiss}>Keep original</Button>
          <Button disabled={needsReview || !draft.trim() || draft.trim() === suggestion.original.trim()}
            onClick={() => { suggestion.apply(draft.trim()); dismiss(); }}>Apply changes</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
