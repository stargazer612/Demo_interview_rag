import { listUploadedBlocks } from "./pdf-rag";
import type { SuggestedQuestion, TranscriptLine } from "./types";

const STOP = new Set([
  "the", "and", "for", "that", "with", "this", "from", "your", "have", "are",
  "was", "were", "what", "when", "where", "which", "into", "about", "than",
  "then", "them", "they", "their", "there", "been", "will", "would", "could",
  "should", "you", "our", "just", "like", "really", "going", "want", "tell",
  "lets", "let", "move", "talk", "talked", "discuss", "discussed", "using",
  "used", "because", "also", "each", "does", "did", "dont", "how", "why",
  "can", "its", "not", "but", "had", "has", "here", "over", "under", "please",
  "walk", "through", "given", "doing", "done", "make", "made", "more", "most",
  "some", "any", "all", "out", "too", "very", "got", "get", "said", "say",
  "says", "mentioned", "keep", "keeps", "stay", "stays", "need", "needs",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 3 && !STOP.has(token));
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 30 && /[a-z]/i.test(sentence));
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function passageKey(text: string): string {
  return text.slice(0, 72).toLowerCase().replace(/\s+/g, " ").trim();
}

type Passage = {
  source: string;
  text: string;
  score: number;
  terms: string[];
};

function quoteFor(passage: Passage, lines: TranscriptLine[]): TranscriptLine {
  const recent = lines.slice(-8);
  let best = lines[lines.length - 1];
  let bestScore = -1;
  for (const line of recent) {
    const tokens = new Set(tokenize(line.text));
    const score = passage.terms.reduce(
      (total, term) => total + (tokens.has(term) ? 1 : 0),
      0,
    );
    if (score > 0 && score >= bestScore) {
      best = line;
      bestScore = score;
    }
  }
  return best;
}

const FOLLOW_UPS = [
  (topic: string) =>
    `How does ${topic} change what you would do here, and what fails if that assumption is wrong?`,
  (topic: string) =>
    `Walk through ${topic} on this example. What did you measure, and what would you try next?`,
  (topic: string) =>
    `Why this approach for ${topic} instead of the obvious alternative, given what you just described?`,
];

function missingDocument(last: TranscriptLine | undefined): SuggestedQuestion[] {
  return [
    {
        question: "Upload a reference PDF in Brain, then click Suggest questions again.",
      reason:
        "Suggestions are written from an uploaded document and the latest lines of the interview.",
      triggeredByQuote: last?.text ?? null,
      checklistGap: "Missing reference PDF",
    },
  ];
}

function alreadyUsed(passage: Passage, previous: SuggestedQuestion[]): boolean {
  const key = passageKey(passage.text);
  return previous.some((question) =>
    `${question.question} ${question.reason}`.toLowerCase().includes(key),
  );
}

/**
 * Questions for the interviewer, grounded in uploaded PDF sentences and the
 * latest transcript lines. A later click skips sentences already suggested.
 */
export function suggestFromDiscussion(
  ownerSub: string,
  lines: TranscriptLine[],
  previous: SuggestedQuestion[] = [],
): SuggestedQuestion[] {
  const last = lines[lines.length - 1];
  const blocks = listUploadedBlocks(ownerSub);
  if (!blocks.length) return missingDocument(last);

  const recent = lines.slice(-8);
  const latestTokens = new Set(
    tokenize(recent.slice(-2).map((line) => line.text).join(" ")),
  );
  const weights = new Map<string, number>();
  recent.forEach((line, index) => {
    const recency =
      index >= recent.length - 1 ? 3 : index >= recent.length - 2 ? 2 : 1;
    for (const token of tokenize(line.text)) {
      weights.set(token, (weights.get(token) ?? 0) + recency);
    }
  });

  const ranked: Passage[] = [];
  if (weights.size) {
    for (const block of blocks) {
      for (const sentence of splitSentences(block.text)) {
        const tokens = [...new Set(tokenize(sentence))];
        const overlap = tokens.filter((token) => weights.has(token));
        if (!overlap.length) continue;
        if (latestTokens.size && !overlap.some((token) => latestTokens.has(token))) {
          continue;
        }
        const score = overlap.reduce(
          (total, token) => total + (weights.get(token) ?? 0),
          0,
        );
        const terms = [...overlap].sort(
          (a, b) => (weights.get(b) ?? 0) - (weights.get(a) ?? 0),
        );
        ranked.push({ source: block.source, text: sentence, score, terms });
      }
    }
  }

  ranked.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const passages = ranked.filter((passage) => {
    const key = passageKey(passage.text);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (!passages.length) {
    return [
      {
        question:
          "The latest lines do not match the uploaded notes yet. Stay with a topic from that PDF, then click Suggest questions again.",
        reason:
          "No indexed sentence shares terms with the most recent part of the interview.",
        triggeredByQuote: last?.text ?? null,
        checklistGap: "No matching passage",
      },
    ];
  }

  const fromNotes = previous.filter((question) => question.reason.startsWith("From "));
  const newest = lines[lines.length - 1]?.text;
  if (
    fromNotes.length > 0 &&
    fromNotes.some((question) => question.triggeredByQuote === newest)
  ) {
    return fromNotes.slice(0, 3);
  }

  const fresh = passages.filter((passage) => !alreadyUsed(passage, previous));
  if (!fresh.length) return fromNotes.slice(0, 3);

  return fresh.slice(0, 3).map((passage, index) => {
    const quote = quoteFor(passage, lines);
    const topic = passage.terms.slice(0, 3).join(", ");
    const note = clip(passage.text, 150);
    return {
      question: `You mentioned “${clip(quote.text, 110)}”. The notes say “${note}”. ${FOLLOW_UPS[index % FOLLOW_UPS.length](topic)}`,
      reason: `From ${passage.source}. Passage: ${clip(passage.text, 180)}`,
      triggeredByQuote: quote.text,
      checklistGap: topic,
    };
  });
}
