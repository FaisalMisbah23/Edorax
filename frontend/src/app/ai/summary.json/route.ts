import { NextResponse } from "next/server";
import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { serverApiFetch } from "@/lib/api-server";
import { buildAiSummaryJson } from "@/lib/geo";

export const dynamic = "force-dynamic";

export async function GET() {
  let courses: CatalogCourseSummary[] = [];
  try {
    const res = await serverApiFetch<{ courses: CatalogCourseSummary[] }>("/api/v1/catalog", { token: null });
    courses = res.courses;
  } catch {
    // Serve summary metadata even if live catalog fetch fails.
  }

  return NextResponse.json(buildAiSummaryJson(courses), {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=900",
    },
  });
}
