import { NextResponse } from "next/server";
import { analyzeTranscriptWindow, emptyChecklist } from "@/lib/analyzer";
import { gateApiRequest, sanitizeLines } from "@/lib/api-guard";
import type { AnalyzeResponse, SredChecklist } from "@/lib/types";

export const runtime = "nodejs";

type Body = {
  lines?: unknown;
  previous?: SredChecklist;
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

    // Local rules engine only — no third-party model calls, no paid API spend.
    const checklist = analyzeTranscriptWindow(lines, body.previous);
    const response: AnalyzeResponse = { checklist, source: "rules" };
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
