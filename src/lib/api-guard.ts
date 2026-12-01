import { NextResponse } from "next/server";
import { requireIdentity } from "../../cursor/identity";
import type { TranscriptLine } from "./types";

export const MAX_BODY_BYTES = 80_000;
export const MAX_LINES = 200;
export const MAX_LINE_CHARS = 1_200;
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX = 40;

type Bucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, Bucket>();

export async function requireCaller(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  return identity;
}

export function enforceRateLimit(key: string): NextResponse | null {
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return null;
  }
  if (existing.count >= RATE_LIMIT_MAX) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429 },
    );
  }
  existing.count += 1;
  return null;
}

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; raw: string; json: unknown } | { ok: false; response: NextResponse }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Request body too large." },
        { status: 413 },
      ),
    };
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Request body too large." },
        { status: 413 },
      ),
    };
  }

  try {
    return { ok: true, raw, json: raw ? JSON.parse(raw) : {} };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400 },
      ),
    };
  }
}

export function sanitizeLines(input: unknown): TranscriptLine[] | null {
  if (!Array.isArray(input)) return null;
  if (input.length > MAX_LINES) return null;

  const lines: TranscriptLine[] = [];
  for (const item of input) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    if (typeof row.id !== "string" || row.id.length > 80) return null;
    if (typeof row.text !== "string") return null;
    if (row.text.length > MAX_LINE_CHARS) return null;
    if (typeof row.timestampSec !== "number" || !Number.isFinite(row.timestampSec)) {
      return null;
    }
    const speaker = row.speaker;
    if (
      speaker !== "Consultant" &&
      speaker !== "Client" &&
      speaker !== "Speaker 1" &&
      speaker !== "Speaker 2"
    ) {
      return null;
    }
    lines.push({
      id: row.id,
      speaker,
      text: row.text,
      timestampSec: Math.max(0, Math.floor(row.timestampSec)),
    });
  }
  return lines;
}

export async function gateApiRequest(request: Request) {
  const identity = await requireCaller(request);
  if (identity instanceof Response) return { error: identity };

  const limited = enforceRateLimit(identity.sub);
  if (limited) return { error: limited };

  const body = await readJsonBody(request);
  if (!body.ok) return { error: body.response };

  return { identity, json: body.json };
}
