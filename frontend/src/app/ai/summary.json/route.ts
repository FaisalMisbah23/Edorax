import { NextResponse } from "next/server";
import { DISCOVERY_SECURITY_HEADERS, buildAiSummaryJson, discoveryCacheControl } from "@/lib/geo";
import { getHomeCatalogResult } from "@/lib/home-catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const { courses, failed } = await getHomeCatalogResult();

  return NextResponse.json(buildAiSummaryJson(courses), {
    headers: {
      "Cache-Control": discoveryCacheControl(failed),
      ...DISCOVERY_SECURITY_HEADERS,
    },
  });
}
