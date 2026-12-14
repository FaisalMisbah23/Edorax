import { NextResponse } from "next/server";
import { DISCOVERY_SECURITY_HEADERS, buildAiServiceJson } from "@/lib/geo";

export function GET() {
  return NextResponse.json(buildAiServiceJson(), {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=3600",
      ...DISCOVERY_SECURITY_HEADERS,
    },
  });
}
