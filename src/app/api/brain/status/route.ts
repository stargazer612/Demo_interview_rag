import { NextResponse } from "next/server";
import { enforceRateLimit, requireCaller } from "@/lib/api-guard";
import { getOrCreateIndex } from "@/lib/pdf-rag";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireCaller(request);
  if (identity instanceof Response) return identity;

  const limited = enforceRateLimit(`brain-status:${identity.sub}`);
  if (limited) return limited;

  const index = getOrCreateIndex(identity.sub);
  const sources = [...new Set(index.blocks.map((b) => b.source))];

  return NextResponse.json(
    {
      blocks: index.blocks.length,
      sources,
      updatedAt: index.updatedAt,
      modes: {
        web: "tf-idf retrieval + extractive answers",
        localNotebook: "FAISS + OCR + Ollama (notebooks/sred-pdf-rag.ipynb)",
      },
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
