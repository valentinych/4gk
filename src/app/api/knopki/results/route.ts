import { NextResponse } from "next/server";
import { loadKnopkiResults } from "@/lib/knopki-results";

export const dynamic = "force-dynamic";

export async function GET() {
  const results = await loadKnopkiResults();
  return NextResponse.json(results, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
