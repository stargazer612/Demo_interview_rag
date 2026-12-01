import { KNOWLEDGE_PROMPT_BLOCK } from "./sred-knowledge";
import type {
  CallSummary,
  ChecklistStatus,
  EvidenceField,
  QualificationOutlook,
  SredChecklist,
  SuggestedQuestion,
  TranscriptLine,
} from "./types";

export function emptyChecklist(): SredChecklist {
  const blank = (): EvidenceField => ({
    status: "Not Discussed Yet",
    summary: null,
    exactQuote: null,
    speaker: null,
  });

  return {
    projectDescription: blank(),
    technologicalUncertainty: blank(),
    systematicInvestigation: blank(),
    workPerformed: blank(),
    advancement: blank(),
    missingItems: [
      "Project technical boundary",
      "Technological uncertainty in client's words",
      "Systematic experiments / hypotheses",
      "Technological advancement or failed learning",
      "Contemporaneous evidence (logs, design docs)",
    ],
    suggestedQuestions: [],
    lastAnalyzedAt: null,
    linesAnalyzed: 0,
  };
}

function clientLines(lines: TranscriptLine[]): TranscriptLine[] {
  return lines.filter(
    (l) =>
      l.speaker === "Client" ||
      l.speaker === "Speaker 2" ||
      l.speaker === "Speaker 1",
  );
}

function findQuote(
  lines: TranscriptLine[],
  predicates: RegExp[],
): TranscriptLine | null {
  for (const line of clientLines(lines)) {
    if (predicates.some((re) => re.test(line.text))) return line;
  }
  return null;
}

function statusFromQuote(
  quote: TranscriptLine | null,
  partialIf?: RegExp,
): ChecklistStatus {
  if (!quote) return "Not Discussed Yet";
  if (partialIf && partialIf.test(quote.text)) return "Partial";
  return "Identified";
}

function setField(
  quote: TranscriptLine | null,
  summary: string | null,
  partialIf?: RegExp,
): EvidenceField {
  return {
    status: statusFromQuote(quote, partialIf),
    summary: quote ? summary : null,
    exactQuote: quote?.text ?? null,
    speaker: quote?.speaker ?? null,
  };
}

function buildQuestions(
  checklist: Omit<SredChecklist, "suggestedQuestions" | "lastAnalyzedAt" | "linesAnalyzed" | "missingItems">,
  missingItems: string[],
): SuggestedQuestion[] {
  const questions: SuggestedQuestion[] = [];

  if (checklist.technologicalUncertainty.status !== "Identified") {
    questions.push({
      question:
        "What specifically could not be resolved using standard practice, vendor docs, or known industry methods?",
      reason:
        "Need technological uncertainty in the client's own words before claiming SR&ED eligibility.",
      triggeredByQuote: checklist.projectDescription.exactQuote,
      checklistGap: "Technological uncertainty",
    });
  } else if (checklist.systematicInvestigation.status === "Not Discussed Yet") {
    questions.push({
      question:
        "After the standard approach failed, what hypotheses did you form and what experiments did you run to test them?",
      reason:
        "CRA looks for systematic investigation—hypotheses, trials, and measured outcomes—not ad-hoc tinkering.",
      triggeredByQuote: checklist.technologicalUncertainty.exactQuote,
      checklistGap: "Systematic investigation",
    });
  }

  if (
    checklist.systematicInvestigation.status === "Partial" ||
    (checklist.systematicInvestigation.status === "Identified" &&
      checklist.advancement.status === "Not Discussed Yet")
  ) {
    questions.push({
      question:
        "What do you know now about the system that you did not know when you started—including from failed designs?",
      reason:
        "Technological advancement can be knowledge gained even when a commercial goal was only partly met.",
      triggeredByQuote: checklist.systematicInvestigation.exactQuote,
      checklistGap: "Technological advancement",
    });
  }

  if (missingItems.some((m) => /evidence|logs|docs/i.test(m))) {
    questions.push({
      question:
        "Can you share contemporaneous experiment logs, discarded design notes, or measurement artifacts from the investigation period?",
      reason:
        "Contemporaneous records substantially strengthen a SR&ED claim file.",
      triggeredByQuote:
        checklist.workPerformed.exactQuote ??
        checklist.systematicInvestigation.exactQuote,
      checklistGap: "Contemporaneous evidence",
    });
  }

  if (
    checklist.workPerformed.status !== "Not Discussed Yet" &&
    !/week|month|hour|sprint/i.test(
      checklist.workPerformed.exactQuote ?? "",
    )
  ) {
    questions.push({
      question:
        "Of the calendar effort, how much was experimental investigation versus routine implementation after the uncertainty was resolved?",
      reason:
        "Helps separate eligible SR&ED from supporting or routine work.",
      triggeredByQuote: checklist.workPerformed.exactQuote,
      checklistGap: "Work boundary",
    });
  }

  return questions.slice(0, 3);
}

/** Incremental rule-based analyzer — works offline for the Dec 3 demo. */
export function analyzeTranscriptWindow(
  allLines: TranscriptLine[],
  previous?: SredChecklist,
): SredChecklist {
  const projectQuote = findQuote(allLines, [
    /rebuild|engine|service|project|building|develop|platform|system/i,
  ]);
  const uncertaintyQuote = findQuote(allLines, [
    /still spiked|couldn't|could not|didn't work|did not work|failed|uncertainty|on paper|standard approach|should have worked/i,
  ]);
  const investigationQuote = findQuote(allLines, [
    /hypothes|experiment|instrument|flame graph|tested|trial|compared|measurement|synthetic load/i,
  ]);
  const workQuote = findQuote(allLines, [
    /weeks of|we replaced|we tried|we formed|we instrumented|we learned|we landed/i,
  ]);
  const advancementQuote = findQuote(allLines, [
    /learned that|advancement|knowledge|proving which|now that we|didn'?t at the start/i,
  ]);

  const projectDescription = setField(
    projectQuote,
    projectQuote
      ? "Client described a technical project boundary and target outcome."
      : null,
  );
  const technologicalUncertainty = setField(
    uncertaintyQuote,
    uncertaintyQuote
      ? "Client described a problem that standard approaches did not resolve."
      : null,
  );
  const systematicInvestigation = setField(
    investigationQuote,
    investigationQuote
      ? "Client described hypotheses, experiments, or measured comparisons."
      : null,
    /we tried (?!.*hypothes)/i,
  );
  const workPerformed = setField(
    workQuote,
    workQuote
      ? "Client described concrete technical work and iteration."
      : null,
  );
  const advancement = setField(
    advancementQuote,
    advancementQuote
      ? "Client articulated new technical knowledge or capability gained."
      : null,
  );

  const missingItems: string[] = [];
  if (projectDescription.status === "Not Discussed Yet") {
    missingItems.push("Project technical boundary");
  }
  if (technologicalUncertainty.status !== "Identified") {
    missingItems.push("Technological uncertainty in client's words");
  }
  if (systematicInvestigation.status !== "Identified") {
    missingItems.push("Systematic experiments / hypotheses");
  }
  if (advancement.status !== "Identified") {
    missingItems.push("Technological advancement or failed learning");
  }
  if (
    !allLines.some((l) =>
      /log|design doc|documentation|records|artifact/i.test(l.text),
    )
  ) {
    missingItems.push("Contemporaneous evidence (logs, design docs)");
  }

  const base = {
    projectDescription,
    technologicalUncertainty,
    systematicInvestigation,
    workPerformed,
    advancement,
  };

  return {
    ...base,
    missingItems,
    suggestedQuestions: buildQuestions(base, missingItems),
    lastAnalyzedAt: new Date().toISOString(),
    linesAnalyzed: allLines.length || previous?.linesAnalyzed || 0,
  };
}

export function finalizeCall(
  lines: TranscriptLine[],
  checklist: SredChecklist,
): CallSummary {
  const identified = [
    checklist.projectDescription,
    checklist.technologicalUncertainty,
    checklist.systematicInvestigation,
    checklist.advancement,
  ].filter((f) => f.status === "Identified").length;

  let outlook: QualificationOutlook;
  if (identified >= 3) outlook = "Likely qualifying signals";
  else if (identified >= 1) outlook = "Mixed / needs more evidence";
  else outlook = "Insufficient discussion so far";

  const covered: string[] = [];
  const gaps: string[] = [...checklist.missingItems];

  if (checklist.projectDescription.status === "Identified") {
    covered.push("Project description captured");
  }
  if (checklist.technologicalUncertainty.status === "Identified") {
    covered.push("Technological uncertainty described");
  }
  if (checklist.systematicInvestigation.status === "Identified") {
    covered.push("Systematic investigation discussed");
  }
  if (checklist.advancement.status === "Identified") {
    covered.push("Technological advancement articulated");
  }

  const rationale =
    outlook === "Likely qualifying signals"
      ? "The conversation includes multiple SR&ED pillars in the client's own words, with failed standard approaches and experimental iteration. Remaining gaps are mostly documentary evidence."
      : outlook === "Mixed / needs more evidence"
        ? "Some eligibility signals appeared, but one or more pillars are still thin or missing. Follow-up questions should close those gaps before a qualification view hardens."
        : "The call has not yet established technological uncertainty, systematic investigation, or advancement with client quotes. Continue discovery before any eligibility framing.";

  const gapBullets =
    gaps.length > 0
      ? gaps.map((g) => `• ${g}`).join("\n")
      : "• None material from this discussion";

  const quoteBlock = [
    checklist.technologicalUncertainty.exactQuote,
    checklist.systematicInvestigation.exactQuote,
    checklist.advancement.exactQuote,
  ]
    .filter(Boolean)
    .slice(0, 2)
    .map((q) => `“${q}”`)
    .join("\n");

  const emailDraft = `Subject: Follow-up from today's SR&ED technical discussion

Hi,

Thank you for walking us through the technical work today. Based on what was discussed, we want to make sure we capture the SR&ED-relevant details accurately and gather any missing supporting materials.

What we heard (in your words):
${quoteBlock || "• We will refine this once a few more technical details are confirmed."}

To complete our file, could you please send:
${gapBullets}

If helpful, we can schedule a short follow-up focused only on the open items above.

Best regards,
[Consultant name]
EY SR&ED team`;

  void lines;
  return { outlook, rationale, covered, gaps, emailDraft };
}

export function buildLlmSystemPrompt(): string {
  return `You are an EY SR&ED Live Co-Pilot assistant for Canadian SR&ED discovery calls.
Rules:
1. Only use facts spoken in the transcript or in the SR&ED knowledge below.
2. Never invent uncertainties, experiments, or advancements.
3. Every suggested question should include triggeredByQuote from the transcript when available; otherwise explain the gap.
4. Mark pillars as "Not Discussed Yet" when absent.
5. Return strict JSON matching the schema requested by the user.

SR&ED knowledge:
${KNOWLEDGE_PROMPT_BLOCK}`;
}
