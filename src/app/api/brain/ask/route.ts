import { NextResponse } from "next/server";
import { gateApiRequest } from "@/lib/api-guard";
import {
  answerWithOptionalOllama,
  retrieveForQuestion,
} from "@/lib/pdf-rag";

export const runtime = "nodejs";

type Body = {
  question?: unknown;
  topK?: unknown;
};

export async function POST(request: Request) {
  const gated = await gateApiRequest(request);
  if ("error" in gated) return gated.error;

  const body = gated.json as Body;
  const question =
    typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
  if (!question) {
    return NextResponse.json(
      { error: "Question is required." },
      { status: 400 },
    );
  }

  const topK =
    typeof body.topK === "number" && body.topK > 0 && body.topK <= 8
      ? Math.floor(body.topK)
      : 4;

  const chunks = retrieveForQuestion(gated.identity.sub, question, topK);
  const result = await answerWithOptionalOllama(question, chunks);

  return NextResponse.json(
    {
      answer: result.answer,
      mode: result.mode,
      chunks: chunks.map((c) => ({
        id: c.id,
        source: c.source,
        page: c.page,
        score: Number(c.score.toFixed(4)),
        excerpt: c.text.slice(0, 220),
      })),
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
