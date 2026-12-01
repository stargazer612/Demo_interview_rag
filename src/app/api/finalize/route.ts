import { NextResponse } from "next/server";
import { analyzeTranscriptWindow, finalizeCall } from "@/lib/analyzer";
import type { FinalizeResponse, SredChecklist, TranscriptLine } from "@/lib/types";

export const runtime = "nodejs";

type Body = {
  lines: TranscriptLine[];
  checklist?: SredChecklist;
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;
    const lines = Array.isArray(body.lines) ? body.lines : [];
    const checklist =
      body.checklist ?? analyzeTranscriptWindow(lines);

    const summary = finalizeCall(lines, checklist);
    const response: FinalizeResponse = { summary, source: "rules" };
    return NextResponse.json(response);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Finalize failed",
      },
      { status: 400 },
    );
  }
}
