import { NextResponse } from "next/server";
import { analyzeTranscriptWindow, emptyChecklist } from "@/lib/analyzer";
import { gateApiRequest, sanitizeLines } from "@/lib/api-guard";
import { retrieveContext } from "@/lib/pdf-rag";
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

    // Ground suggested questions with retrieved SR&ED brain passages (notebook RAG).
    const recentClient = lines
      .filter((l) => l.speaker === "Client" || l.speaker === "Speaker 2")
      .slice(-4)
      .map((l) => l.text)
      .join(" ");
    if (recentClient) {
      const brainHits = retrieveContext(gated.identity.sub, recentClient, 2);
      if (brainHits.length && checklist.suggestedQuestions.length) {
        checklist.suggestedQuestions = checklist.suggestedQuestions.map(
          (q, idx) => {
            const hit = brainHits[idx % brainHits.length];
            return {
              ...q,
              reason: `${q.reason} Brain note: ${hit.text.slice(0, 160)}${
                hit.text.length > 160 ? "…" : ""
              }`,
            };
          },
        );
      }
    }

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
