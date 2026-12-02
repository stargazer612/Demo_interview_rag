import { listUploadedBlocks } from "./pdf-rag";
import type { SuggestedQuestion, TranscriptLine } from "./types";

const OLLAMA_TIMEOUT_MS = 90_000;

function speakerName(speaker: TranscriptLine["speaker"]): string {
  return speaker === "Client" || speaker === "Speaker 2" ? "Candidate" : "Interviewer";
}

function documentContext(ownerSub: string): string | null {
  const blocks = listUploadedBlocks(ownerSub);
  if (!blocks.length) return null;
  const bySource = new Map<string, string[]>();
  for (const block of blocks) {
    const list = bySource.get(block.source) ?? [];
    list.push(block.text);
    bySource.set(block.source, list);
  }
  const parts = [...bySource.entries()].map(
    ([source, chunks]) => `# ${source}\n${chunks.join("\n")}`,
  );
  return parts.join("\n\n").slice(0, 14_000);
}

function parseModelQuestions(raw: string): SuggestedQuestion[] | null {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;

  let data: unknown;
  try {
    data = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }

  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object" && "questions" in data
      ? (data as { questions?: unknown }).questions
      : null;
  if (!Array.isArray(list)) return null;

  const questions: SuggestedQuestion[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const question = typeof row.question === "string" ? row.question.trim() : "";
    if (question.length < 12) continue;
    const reason =
      typeof row.reason === "string" && row.reason.trim()
        ? row.reason.trim()
        : "Written from the transcript and the uploaded notes.";
    const quote =
      typeof row.triggeredByQuote === "string" && row.triggeredByQuote.trim()
        ? row.triggeredByQuote.trim()
        : null;
    const topic =
      typeof row.topic === "string" && row.topic.trim()
        ? row.topic.trim()
        : "Latest discussion";
    questions.push({
      question: question.slice(0, 600),
      reason: reason.slice(0, 500),
      triggeredByQuote: quote ? quote.slice(0, 400) : null,
      checklistGap: topic.slice(0, 80),
    });
    if (questions.length >= 3) break;
  }
  return questions.length ? questions : null;
}

function buildPrompt(
  documents: string,
  lines: TranscriptLine[],
  previous: SuggestedQuestion[],
): string {
  const transcript = lines
    .map((line) => `${speakerName(line.speaker)}: ${line.text}`)
    .join("\n")
    .slice(0, 12_000);
  const asked = previous
    .map((question) => question.question.trim())
    .filter(Boolean)
    .slice(-8);

  return `You assist a live interviewer. Read the reference documents and the transcript. Write the next questions the interviewer should ask the candidate.

Requirements:
- Use both the documents and the conversation. Each question must depend on something in the notes and on what was just said.
- Follow the latest topic. If the conversation has moved on, do not stay on the earlier topic.
- Do not repeat an already asked question, and do not ask a trivial rephrase of one.
- Write the question as something the interviewer can say to the candidate. Be specific. Do not use a stock template.
- Do not invent projects, tools, or results that are absent from the documents and the transcript.
- Return JSON only, with this shape:
{"questions":[{"topic":"short label","question":"the question","reason":"which note and which transcript line it comes from","triggeredByQuote":"the transcript line you used, copied exactly"}]}
- Return 3 questions when the material supports them, otherwise fewer.

Reference documents:
${documents}

Transcript:
${transcript}

Already asked:
${asked.length ? asked.map((question) => `- ${question}`).join("\n") : "- none"}`;
}

async function callOllama(prompt: string): Promise<string> {
  const base = (process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(
    /\/$/,
    "",
  );
  const model = process.env.OLLAMA_MODEL || "mistral";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        options: { temperature: 0.4 },
        prompt,
      }),
    });
    if (!res.ok) {
      throw new Error(`Ollama returned ${res.status}. Check that the ${model} model is installed.`);
    }
    const data = (await res.json()) as { response?: string };
    const text = data.response?.trim();
    if (!text) throw new Error("Ollama returned an empty response.");
    return text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("The local model took too long. Click Suggest questions again.");
    }
    if (error instanceof Error && /Ollama returned|empty response|too long/.test(error.message)) {
      throw error;
    }
    throw new Error(
      `Ollama is not reachable at ${base}. Start Ollama, then click Suggest questions again.`,
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Interviewer questions written by the local Ollama model from the uploaded
 * PDFs and the transcript. Previously asked questions are passed in so the
 * model can move on.
 */
export async function suggestQuestionsWithLlm(
  ownerSub: string,
  lines: TranscriptLine[],
  previous: SuggestedQuestion[] = [],
): Promise<{ questions: SuggestedQuestion[] } | { error: string }> {
  const documents = documentContext(ownerSub);
  if (!documents) {
    return {
      error: "Upload a reference PDF in Brain before suggesting questions.",
    };
  }

  try {
    const raw = await callOllama(buildPrompt(documents, lines, previous));
    const parsed = parseModelQuestions(raw);
    if (!parsed) {
      return { error: "The model did not return usable questions. Try again." };
    }
    const seen = new Set(
      previous.map((question) => question.question.trim().toLowerCase()),
    );
    const fresh = parsed.filter((question) => !seen.has(question.question.trim().toLowerCase()));
    if (!fresh.length) {
      return {
        error:
          "The model repeated questions already shown. Add more of the conversation, then try again.",
      };
    }
    return { questions: fresh };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Question generation failed.",
    };
  }
}
