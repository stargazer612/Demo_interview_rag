import { NextResponse } from "next/server";
import { analyzeTranscriptWindow, finalizeCall } from "@/lib/analyzer";
import { gateApiRequest, sanitizeLines } from "@/lib/api-guard";
import type { FinalizeResponse, SredChecklist } from "@/lib/types";

export const runtime = "nodejs";

type Body = {
  lines?: unknown;
  checklist?: SredChecklist;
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

    const checklist =
      body.checklist ?? analyzeTranscriptWindow(lines);

    const summary = finalizeCall(lines, checklist);
    const response: FinalizeResponse = { summary, source: "rules" };
    return NextResponse.json(response, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Finalize failed",
      },
      { status: 400 },
    );
  }
}
