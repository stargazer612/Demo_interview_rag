import { NextResponse } from "next/server";
import { SRED_KNOWLEDGE, searchKnowledge } from "@/lib/sred-knowledge";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q");
  if (q) {
    return NextResponse.json({ results: searchKnowledge(q) });
  }
  return NextResponse.json({ results: SRED_KNOWLEDGE });
}
