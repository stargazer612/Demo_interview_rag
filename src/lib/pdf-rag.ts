/**
 * Web port of notebooks/sred-pdf-rag.ipynb (PDF extract → chunk → retrieve → answer).
 * Heavy stack (FAISS / sentence-transformers / Tesseract / Ollama) stays in
 * brain/pipeline.py for local offline use. This module keeps the same flow
 * with TF-IDF retrieval + extractive answers so the published app stays light.
 */

import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { SRED_KNOWLEDGE } from "./sred-knowledge";

const require = createRequire(path.join(process.cwd(), "package.json"));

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

// Route bundles each get their own module copy. Keep the index on globalThis
// so upload (ingest) and questions (ask) see the same documents.
const indexes: Map<string, BrainIndex> = (() => {
  const g = globalThis as typeof globalThis & {
    __sredBrainIndexes?: Map<string, BrainIndex>;
  };
  if (!g.__sredBrainIndexes) g.__sredBrainIndexes = new Map();
  return g.__sredBrainIndexes;
})();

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

const FILE_WORDS = new Set([
  "pdf",
  "pdfs",
  "document",
  "documents",
  "file",
  "files",
  "upload",
  "uploaded",
  "resume",
  "attachment",
  "attached",
]);

const GENERIC_ASK = new Set([
  "discuss",
  "discussed",
  "discusses",
  "discussion",
  "summarize",
  "summarise",
  "summary",
  "overview",
  "contents",
  "content",
  "contain",
  "contains",
  "contained",
  "about",
  "cover",
  "covers",
  "covered",
  "say",
  "says",
  "said",
  "talk",
  "talks",
  "talked",
  "mention",
  "mentions",
  "mentioned",
  "describe",
  "describes",
  "described",
  "explain",
  "explains",
  "explained",
  "tell",
  "show",
  "shows",
  "read",
]);

function isUploaded(block: DocBlock): boolean {
  return !block.source.startsWith("seed:");
}

function contentTokens(question: string): string[] {
  return tokenize(question).filter(
    (t) => !FILE_WORDS.has(t) && !GENERIC_ASK.has(t),
  );
}

function namedUploadSource(question: string, uploaded: DocBlock[]): string | null {
  const tokens = new Set(tokenize(question));
  const sources = [...new Set(uploaded.map((b) => b.source))];
  const matches = sources.filter((source) =>
    tokenize(source).some((t) => tokens.has(t) && !FILE_WORDS.has(t)),
  );
  return matches.length === 1 ? matches[0] : null;
}

/** Questions about the uploaded file rather than the seeded CRA cards. */
function asksAboutUpload(question: string, uploaded: DocBlock[]): boolean {
  const tokens = tokenize(question);
  if (tokens.some((t) => FILE_WORDS.has(t))) return true;
  if (!uploaded.length) return false;
  if (namedUploadSource(question, uploaded)) return true;
  return (
    tokens.some((t) => GENERIC_ASK.has(t)) && contentTokens(question).length === 0
  );
}

function asRetrieved(block: DocBlock, score: number): RetrievedChunk {
  return {
    id: block.id,
    source: block.source,
    page: block.page,
    text: block.text,
    score,
  };
}

/** TF-IDF-ish cosine retrieval (notebook Step 4 equivalent without FAISS). */
function scoreBlocks(
  blocks: DocBlock[],
  question: string,
  topK: number,
): RetrievedChunk[] {
  const qTokens = tokenize(question);
  if (!qTokens.length || !blocks.length) return [];

  const df = new Map<string, number>();
  const docs = blocks.map((block) => {
    const counts = new Map<string, number>();
    for (const t of tokenize(`${block.text} ${isUploaded(block) ? block.source : ""}`)) {
      if (FILE_WORDS.has(t)) continue;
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

export function listUploadedBlocks(ownerSub: string): DocBlock[] {
  return getOrCreateIndex(ownerSub).blocks.filter(isUploaded);
}

export function retrieveContext(
  ownerSub: string,
  question: string,
  topK = 4,
): RetrievedChunk[] {
  const index = getOrCreateIndex(ownerSub);
  return scoreBlocks(index.blocks, question, topK);
}

/**
 * Ask-box retrieval. "What is discussed in the pdf?" has no words in common
 * with a resume, so plain TF-IDF latches onto the seeded "Not Discussed Yet"
 * card. Document questions read the uploaded file instead.
 */
export function retrieveForQuestion(
  ownerSub: string,
  question: string,
  topK = 4,
): RetrievedChunk[] {
  const index = getOrCreateIndex(ownerSub);
  const uploaded = index.blocks.filter(isUploaded);
  if (!asksAboutUpload(question, uploaded)) {
    return scoreBlocks(index.blocks, question, topK);
  }
  if (!uploaded.length) return [];

  const source =
    namedUploadSource(question, uploaded) ??
    uploaded[uploaded.length - 1]?.source;
  const fromSource = uploaded.filter((b) => b.source === source);
  const topical = contentTokens(question);
  if (!topical.length) {
    return fromSource
      .slice(0, topK)
      .map((block, i) => asRetrieved(block, 1 - i * 0.01));
  }

  const hits = scoreBlocks(fromSource, question, topK);
  if (hits.length) return hits;
  return fromSource
    .slice(0, topK)
    .map((block, i) => asRetrieved(block, 1 - i * 0.01));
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
  if (
    chunks.every((c) => c.source === best.source && !best.source.startsWith("seed:")) &&
    best.id.endsWith("-0")
  ) {
    let body = best.text;
    for (const chunk of chunks.slice(1)) {
      const overlap = body.slice(-80);
      body += chunk.text.startsWith(overlap)
        ? chunk.text.slice(overlap.length)
        : `\n${chunk.text}`;
    }
    const clipped = body.slice(0, 1400);
    return {
      answer: `From ${best.source}:\n\n${clipped}${body.length > 1400 ? "…" : ""}`,
      mode: "extractive",
    };
  }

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
  // Next bundles pdf.js away from its worker file. Point at the real worker
  // in node_modules so text extraction can run.
  const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  PDFParse.setWorker(pathToFileURL(workerPath).href);

  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const parsed = await parser.getText();
    return parsed.text || "";
  } finally {
    await parser.destroy();
  }
}
