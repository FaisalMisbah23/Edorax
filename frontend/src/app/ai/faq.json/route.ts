import { NextResponse } from "next/server";
import { DISCOVERY_SECURITY_HEADERS, buildAiFaqJson } from "@/lib/geo";

export function GET() {
  return NextResponse.json(buildAiFaqJson(), {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=3600",
      ...DISCOVERY_SECURITY_HEADERS,
    },
  });
}
