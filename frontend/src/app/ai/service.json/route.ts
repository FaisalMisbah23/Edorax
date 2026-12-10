import { NextResponse } from "next/server";
import { buildAiServiceJson } from "@/lib/geo";

export function GET() {
  return NextResponse.json(buildAiServiceJson(), {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=3600",
    },
  });
}
