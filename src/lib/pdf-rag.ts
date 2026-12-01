/**
 * Web port of notebooks/sred-pdf-rag.ipynb (PDF extract → chunk → retrieve → answer).
 * Heavy stack (FAISS / sentence-transformers / Tesseract / Ollama) stays in
 * brain/pipeline.py for local offline use. This module keeps the same flow
 * with TF-IDF retrieval + extractive answers so the published app stays light.
 */

import { SRED_KNOWLEDGE } from "./sred-knowledge";

export type DocBlock = {
  id: string;
  source: string;
  page: number;
  text: string;
};

export type RetrievedChunk = {
  id: string;
  source: string;
  page: number;
  text: string;
  score: number;
};

export type BrainIndex = {
  ownerSub: string;
  blocks: DocBlock[];
  updatedAt: string;
};

const indexes = new Map<string, BrainIndex>();

const STOP = new Set([
  "the",
  "and",
  "for",
  "that",
  "with",
  "this",
  "from",
  "your",
  "have",
  "are",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "into",
  "about",
  "than",
  "then",
  "them",
  "they",
  "their",
  "there",
  "been",
  "will",
  "would",
  "could",
  "should",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "or",
  "as",
  "is",
  "it",
  "by",
  "be",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

function chunkText(text: string, source: string, page = 1, size = 700): DocBlock[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const blocks: DocBlock[] = [];
  let i = 0;
  let part = 0;
  while (i < cleaned.length) {
    const slice = cleaned.slice(i, i + size);
    blocks.push({
      id: `${source}-p${page}-${part}`,
      source,
      page,
      text: slice,
    });
    i += size - 80;
    part += 1;
  }
  return blocks;
}

export function seedBlocksFromKnowledge(): DocBlock[] {
  return SRED_KNOWLEDGE.flatMap((chunk, idx) =>
    chunkText(
      `${chunk.title}. ${chunk.content}`,
      `seed:${chunk.id}`,
      idx + 1,
    ),
  );
}

export function getOrCreateIndex(ownerSub: string): BrainIndex {
  const existing = indexes.get(ownerSub);
  if (existing) return existing;
  const created: BrainIndex = {
    ownerSub,
    blocks: seedBlocksFromKnowledge(),
    updatedAt: new Date().toISOString(),
  };
  indexes.set(ownerSub, created);
  return created;
}

export function resetIndex(ownerSub: string): BrainIndex {
  const created: BrainIndex = {
    ownerSub,
    blocks: seedBlocksFromKnowledge(),
    updatedAt: new Date().toISOString(),
  };
  indexes.set(ownerSub, created);
  return created;
}

export function addBlocks(ownerSub: string, blocks: DocBlock[]): BrainIndex {
  const index = getOrCreateIndex(ownerSub);
  index.blocks = [...index.blocks, ...blocks].slice(-800);
  index.updatedAt = new Date().toISOString();
  indexes.set(ownerSub, index);
  return index;
}

export function ingestPlainText(
  ownerSub: string,
  source: string,
  text: string,
): BrainIndex {
  const blocks = chunkText(text, source, 1);
  return addBlocks(ownerSub, blocks);
}

/** TF-IDF-ish cosine retrieval (notebook Step 4 equivalent without FAISS). */
export function retrieveContext(
  ownerSub: string,
  question: string,
  topK = 4,
): RetrievedChunk[] {
  const index = getOrCreateIndex(ownerSub);
  const qTokens = tokenize(question);
  if (!qTokens.length || !index.blocks.length) return [];

  const df = new Map<string, number>();
  const docs = index.blocks.map((block) => {
    const counts = new Map<string, number>();
    for (const t of tokenize(block.text)) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    for (const t of counts.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    return { block, counts };
  });

  const n = docs.length;
  const qtf = new Map<string, number>();
  for (const t of qTokens) qtf.set(t, (qtf.get(t) ?? 0) + 1);

  function weight(term: string, tf: number) {
    const idf = Math.log((1 + n) / (1 + (df.get(term) ?? 0))) + 1;
    return tf * idf;
  }

  const qVec = new Map<string, number>();
  for (const [t, tf] of qtf) qVec.set(t, weight(t, tf));
  const qNorm = Math.sqrt(
    [...qVec.values()].reduce((s, v) => s + v * v, 0),
  ) || 1;

  const scored = docs.map(({ block, counts }) => {
    let dot = 0;
    let dNorm = 0;
    for (const [t, tf] of counts) {
      const w = weight(t, tf);
      dNorm += w * w;
      if (qVec.has(t)) dot += w * (qVec.get(t) as number);
    }
    dNorm = Math.sqrt(dNorm) || 1;
    return {
      id: block.id,
      source: block.source,
      page: block.page,
      text: block.text,
      score: dot / (qNorm * dNorm),
    };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Notebook Step 3 used Ollama. Published app answers extractively from retrieved
 * context only (no third-party model). Optional local Ollama via OLLAMA_BASE_URL.
 */
export function answerFromContext(
  question: string,
  chunks: RetrievedChunk[],
): { answer: string; mode: "extractive" | "ollama" } {
  if (!chunks.length) {
    return {
      answer:
        "Not Discussed Yet in the indexed documents. Upload SR&ED PDFs or ask about the seeded CRA criteria.",
      mode: "extractive",
    };
  }

  const best = chunks[0];
  const supporting = chunks
    .slice(0, 3)
    .map(
      (c, i) =>
        `(${i + 1}) [${c.source} p.${c.page}] ${c.text.slice(0, 280)}${
          c.text.length > 280 ? "…" : ""
        }`,
    )
    .join("\n");

  return {
    answer: `Based only on indexed SR&ED materials:\n\n${best.text.slice(0, 500)}${
      best.text.length > 500 ? "…" : ""
    }\n\nSupporting passages:\n${supporting}\n\nQuestion restated: ${question}`,
    mode: "extractive",
  };
}

export async function answerWithOptionalOllama(
  question: string,
  chunks: RetrievedChunk[],
): Promise<{ answer: string; mode: "extractive" | "ollama" }> {
  const context = chunks.map((c) => c.text).join("\n\n");
  const base = process.env.OLLAMA_BASE_URL?.replace(/\/$/, "");
  if (!base || !context) return answerFromContext(question, chunks);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${base}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model: process.env.OLLAMA_MODEL || "mistral",
        stream: false,
        prompt: `You are a helpful and intelligent SR&ED assistant. Use only the following context. If the answer is missing, say "Not Discussed Yet".\n\nContext:\n${context.slice(0, 6000)}\n\nQuestion:\n${question}\n\nAnswer:`,
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return answerFromContext(question, chunks);
    const data = (await res.json()) as { response?: string };
    const answer = data.response?.trim();
    if (!answer) return answerFromContext(question, chunks);
    return { answer, mode: "ollama" };
  } catch {
    return answerFromContext(question, chunks);
  }
}

export async function extractPdfText(buffer: Buffer): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  const parsed = await parser.getText();
  return parsed.text || "";
}
