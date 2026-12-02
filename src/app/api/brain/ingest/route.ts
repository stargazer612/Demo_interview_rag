import { NextResponse } from "next/server";
import { enforceRateLimit, requireCaller } from "@/lib/api-guard";
import { extractPdfText, ingestPlainText, resetIndex } from "@/lib/pdf-rag";

export const runtime = "nodejs";

const MAX_PDF_BYTES = 4_000_000;

export async function POST(request: Request) {
  const identity = await requireCaller(request);
  if (identity instanceof Response) return identity;

  const limited = enforceRateLimit(`ingest:${identity.sub}`);
  if (limited) return limited;

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Expected multipart form upload." },
      { status: 400 },
    );
  }

  const form = await request.formData();
  const reset = form.get("reset") === "true";
  if (reset) resetIndex(identity.sub);

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "PDF file is required." },
      { status: 400 },
    );
  }

  if (file.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "PDF exceeds 4MB limit." },
      { status: 413 },
    );
  }

  const name = file.name.toLowerCase();
  if (!name.endsWith(".pdf") && file.type !== "application/pdf") {
    return NextResponse.json(
      { error: "Only PDF uploads are supported in the web brain." },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  let text = "";
  try {
    text = await extractPdfText(buffer);
  } catch (error) {
    console.error("PDF ingest failed:", error);
    return NextResponse.json(
      { error: "Could not parse that PDF." },
      { status: 400 },
    );
  }

  if (!text.trim()) {
    return NextResponse.json(
      {
        error:
          "No extractable text. For scanned PDFs use the local notebook pipeline with OCR (brain/pipeline.py).",
      },
      { status: 422 },
    );
  }

  const index = ingestPlainText(
    identity.sub,
    file.name.slice(0, 120),
    text.slice(0, 200_000),
  );

  return NextResponse.json(
    {
      ok: true,
      source: file.name,
      chars: text.length,
      blocks: index.blocks.length,
      updatedAt: index.updatedAt,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
