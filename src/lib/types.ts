export type ChecklistStatus = "Identified" | "Partial" | "Not Discussed Yet";

export type TranscriptLine = {
  id: string;
  speaker: "Consultant" | "Client" | "Speaker 1" | "Speaker 2";
  text: string;
  timestampSec: number;
};

export type EvidenceField = {
  status: ChecklistStatus;
  summary: string | null;
  exactQuote: string | null;
  speaker: string | null;
};

export type SuggestedQuestion = {
  question: string;
  reason: string;
  triggeredByQuote: string | null;
  checklistGap: string;
};

export type SredChecklist = {
  projectDescription: EvidenceField;
  technologicalUncertainty: EvidenceField;
  systematicInvestigation: EvidenceField;
  workPerformed: EvidenceField;
  advancement: EvidenceField;
  missingItems: string[];
  suggestedQuestions: SuggestedQuestion[];
  lastAnalyzedAt: string | null;
  linesAnalyzed: number;
};

export type QualificationOutlook =
  | "Likely qualifying signals"
  | "Mixed / needs more evidence"
  | "Insufficient discussion so far";

export type CallSummary = {
  outlook: QualificationOutlook;
  rationale: string;
  covered: string[];
  gaps: string[];
  emailDraft: string;
};

export type AnalyzeResponse = {
  checklist: SredChecklist;
  source: "rules" | "llm";
};

export type FinalizeResponse = {
  summary: CallSummary;
  source: "rules" | "llm";
};
