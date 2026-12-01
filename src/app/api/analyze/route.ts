import { NextResponse } from "next/server";
import {
  analyzeTranscriptWindow,
  buildLlmSystemPrompt,
  emptyChecklist,
} from "@/lib/analyzer";
import type { AnalyzeResponse, SredChecklist, TranscriptLine } from "@/lib/types";

export const runtime = "nodejs";

type Body = {
  lines: TranscriptLine[];
  previous?: SredChecklist;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const lines = Array.isArray(body.lines) ? body.lines : [];

    if (!lines.length) {
      const empty: AnalyzeResponse = {
        checklist: emptyChecklist(),
        source: "rules",
      };
      return NextResponse.json(empty);
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (apiKey) {
      try {
        const llmChecklist = await analyzeWithLlm(lines, apiKey);
        if (llmChecklist) {
          const response: AnalyzeResponse = {
            checklist: llmChecklist,
            source: "llm",
          };
          return NextResponse.json(response);
        }
      } catch {
        // Fall through to deterministic rules engine.
      }
    }

    const checklist = analyzeTranscriptWindow(lines, body.previous);
    const response: AnalyzeResponse = { checklist, source: "rules" };
    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Analyze failed",
      },
      { status: 400 },
    );
  }
}

async function analyzeWithLlm(
  lines: TranscriptLine[],
  apiKey: string,
): Promise<SredChecklist | null> {
  const recent = lines.slice(-12);
  const transcript = recent
    .map((l) => `[${l.speaker}] ${l.text}`)
    .join("\n");

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildLlmSystemPrompt() },
        {
          role: "user",
          content: `Update the SR&ED checklist from this transcript window. Return JSON with keys: projectDescription, technologicalUncertainty, systematicInvestigation, workPerformed, advancement (each: {status, summary, exactQuote, speaker}), missingItems (string[]), suggestedQuestions (array of {question, reason, triggeredByQuote, checklistGap}).

Transcript:
${transcript}`,
        },
      ],
    }),
  });

  if (!res.ok) return null;
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) return null;

  const parsed = JSON.parse(content) as Partial<SredChecklist>;
  const fallback = analyzeTranscriptWindow(lines);

  return {
    projectDescription: parsed.projectDescription ?? fallback.projectDescription,
    technologicalUncertainty:
      parsed.technologicalUncertainty ?? fallback.technologicalUncertainty,
    systematicInvestigation:
      parsed.systematicInvestigation ?? fallback.systematicInvestigation,
    workPerformed: parsed.workPerformed ?? fallback.workPerformed,
    advancement: parsed.advancement ?? fallback.advancement,
    missingItems: parsed.missingItems ?? fallback.missingItems,
    suggestedQuestions:
      parsed.suggestedQuestions ?? fallback.suggestedQuestions,
    lastAnalyzedAt: new Date().toISOString(),
    linesAnalyzed: lines.length,
  };
}
