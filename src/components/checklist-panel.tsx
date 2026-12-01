"use client";

import type { ChecklistStatus, EvidenceField, SredChecklist } from "@/lib/types";
import { cn } from "@/lib/utils";

const FIELDS: { key: keyof Pick<
  SredChecklist,
  | "projectDescription"
  | "technologicalUncertainty"
  | "systematicInvestigation"
  | "workPerformed"
  | "advancement"
>; label: string }[] = [
  { key: "projectDescription", label: "Project" },
  { key: "technologicalUncertainty", label: "Technological uncertainty" },
  { key: "systematicInvestigation", label: "Systematic investigation" },
  { key: "workPerformed", label: "Work performed" },
  { key: "advancement", label: "Advancement" },
];

function statusTone(status: ChecklistStatus) {
  if (status === "Identified") return "tone-good";
  if (status === "Partial") return "tone-warn";
  return "tone-muted";
}

function FieldRow({ label, field }: { label: string; field: EvidenceField }) {
  return (
    <article className="checklist-row">
      <div className="checklist-row-head">
        <h3>{label}</h3>
        <span className={cn("status-pill", statusTone(field.status))}>
          {field.status}
        </span>
      </div>
      {field.summary ? (
        <p className="checklist-summary">{field.summary}</p>
      ) : (
        <p className="checklist-summary muted">Not Discussed Yet</p>
      )}
      {field.exactQuote ? (
        <blockquote className="quote-chip">
          <span className="quote-meta">{field.speaker ?? "Client"}</span>
          “{field.exactQuote}”
        </blockquote>
      ) : null}
    </article>
  );
}

export function ChecklistPanel({ checklist }: { checklist: SredChecklist }) {
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">Quiet tracker</p>
          <h2>SR&amp;ED checklist</h2>
        </div>
        <p className="panel-meta">
          {checklist.linesAnalyzed} lines · refreshes on new windows
        </p>
      </header>

      <div className="checklist-stack">
        {FIELDS.map(({ key, label }) => (
          <FieldRow key={key} label={label} field={checklist[key]} />
        ))}
      </div>

      {checklist.missingItems.length > 0 ? (
        <div className="missing-box">
          <h3>Still missing</h3>
          <ul>
            {checklist.missingItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
