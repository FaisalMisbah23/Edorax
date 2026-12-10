import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { serverApiFetch } from "@/lib/api-server";
import { buildRssFeedXml } from "@/lib/geo";

export const dynamic = "force-dynamic";

export async function GET() {
  let courses: CatalogCourseSummary[] = [];
  try {
    const res = await serverApiFetch<{ courses: CatalogCourseSummary[] }>("/api/v1/catalog", { token: null });
    courses = res.courses;
  } catch {
    // Keep serving fixed feed items if catalog API is unavailable.
  }

  return new Response(buildRssFeedXml(courses), {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900",
    },
  });
}
