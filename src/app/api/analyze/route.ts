import { NextResponse } from "next/server";
import { analyzeTranscriptWindow, emptyChecklist } from "@/lib/analyzer";
import { gateApiRequest, sanitizeLines } from "@/lib/api-guard";
import { suggestQuestionsWithLlm } from "@/lib/interview-questions";
import type { AnalyzeResponse, SredChecklist } from "@/lib/types";

export const runtime = "nodejs";

type Body = {
  lines?: unknown;
  previous?: SredChecklist;
  suggest?: unknown;
};

export async function POST(request: Request) {
  const gated = await gateApiRequest(request);
  if ("error" in gated) return gated.error;

  try {
    const body = gated.json as Body;
    const lines = sanitizeLines(body.lines ?? []);
    if (!lines) {
      return NextResponse.json(
        { error: "Transcript payload exceeds limits or is invalid." },
        { status: 400 },
      );
    }

    if (!lines.length) {
      const empty: AnalyzeResponse = {
        checklist: emptyChecklist(),
        source: "rules",
      };
      return NextResponse.json(empty, {
        headers: { "cache-control": "private, no-store" },
      });
    }

    const checklist = analyzeTranscriptWindow(lines, body.previous);
    const earlier = Array.isArray(body.previous?.suggestedQuestions)
      ? body.previous.suggestedQuestions
      : [];
    if (body.suggest !== true) {
      checklist.suggestedQuestions = earlier;
      const response: AnalyzeResponse = { checklist, source: "rules" };
      return NextResponse.json(response, {
        headers: { "cache-control": "private, no-store" },
      });
    }

    const suggested = await suggestQuestionsWithLlm(
      gated.identity.sub,
      lines,
      earlier,
    );
    if ("error" in suggested) {
      return NextResponse.json({ error: suggested.error }, { status: 503 });
    }
    checklist.suggestedQuestions = suggested.questions;

    const response: AnalyzeResponse = { checklist, source: "llm" };
    return NextResponse.json(response, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Analyze failed",
      },
      { status: 400 },
    );
  }
}
