import { NextResponse } from "next/server";
import { buildAiFaqJson } from "@/lib/geo";

export function GET() {
  return NextResponse.json(buildAiFaqJson(), {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=3600",
    },
  });
}
