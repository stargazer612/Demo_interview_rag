"use client";

import type { SuggestedQuestion } from "@/lib/types";
import { Button } from "@/components/ui/button";

export function QuestionsPanel({
  questions,
  onRefresh,
  refreshing,
}: {
  questions: SuggestedQuestion[];
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">Mid-call coach</p>
          <h2>Questions to ask</h2>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={onRefresh}
          disabled={refreshing}
        >
          {refreshing ? "Updating…" : "Suggest questions"}
        </Button>
      </header>

      {questions.length === 0 ? (
        <div className="empty-state compact">
          <p>
            Upload a PDF in Brain, keep the transcript current, then click
            Suggest questions. A local Ollama model reads the notes and the
            conversation and writes the next questions. Click again after the
            topic moves.
          </p>
        </div>
      ) : (
        <div className="question-stack">
          {questions.map((q) => (
            <article key={q.question} className="question-card">
              <p className="question-gap">{q.checklistGap}</p>
              <h3>{q.question}</h3>
              <p className="question-reason">{q.reason}</p>
              {q.triggeredByQuote ? (
                <blockquote className="quote-chip">
                  Triggered by: “{q.triggeredByQuote}”
                </blockquote>
              ) : (
                <p className="muted small">Gap only — no quote yet</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
