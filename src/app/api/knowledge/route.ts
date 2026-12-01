import { NextResponse } from "next/server";
import { requireIdentity } from "../../../../cursor/identity";
import { enforceRateLimit } from "@/lib/api-guard";
import { SRED_KNOWLEDGE, searchKnowledge } from "@/lib/sred-knowledge";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;

  const limited = enforceRateLimit(`knowledge:${identity.sub}`);
  if (limited) return limited;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q");
  const results = q ? searchKnowledge(q.slice(0, 120)) : SRED_KNOWLEDGE;
  return NextResponse.json(
    { results },
    { headers: { "cache-control": "private, no-store" } },
  );
}
