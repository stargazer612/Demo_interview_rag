"use client";

import type { CallSummary } from "@/lib/types";
import { Button } from "@/components/ui/button";

export function SummaryPanel({
  summary,
  onEndCall,
  ending,
  hasTranscript,
}: {
  summary: CallSummary | null;
  onEndCall: () => void;
  ending: boolean;
  hasTranscript: boolean;
}) {
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">End of call</p>
          <h2>Outlook &amp; email draft</h2>
        </div>
        <Button
          size="sm"
          variant="accent"
          onClick={onEndCall}
          disabled={!hasTranscript || ending}
        >
          {ending ? "Drafting…" : "End call & draft"}
        </Button>
      </header>

      {!summary ? (
        <div className="empty-state compact">
          <p>
            When the call ends, the co-pilot drafts a qualification outlook and
            a follow-up email that only asks for items still missing.
          </p>
        </div>
      ) : (
        <div className="summary-stack">
          <div className="outlook-banner" data-outlook={summary.outlook}>
            <p className="eyebrow">Qualification outlook</p>
            <h3>{summary.outlook}</h3>
            <p>{summary.rationale}</p>
          </div>

          <div className="two-col">
            <div>
              <h4>Covered</h4>
              <ul>
                {summary.covered.length ? (
                  summary.covered.map((c) => <li key={c}>{c}</li>)
                ) : (
                  <li className="muted">Nothing solid yet</li>
                )}
              </ul>
            </div>
            <div>
              <h4>Gaps</h4>
              <ul>
                {summary.gaps.length ? (
                  summary.gaps.map((g) => <li key={g}>{g}</li>)
                ) : (
                  <li className="muted">No material gaps</li>
                )}
              </ul>
            </div>
          </div>

          <div className="email-draft">
            <div className="email-head">
              <h4>Follow-up email</h4>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  navigator.clipboard.writeText(summary.emailDraft)
                }
              >
                Copy
              </Button>
            </div>
            <pre>{summary.emailDraft}</pre>
          </div>
        </div>
      )}
    </section>
  );
}
