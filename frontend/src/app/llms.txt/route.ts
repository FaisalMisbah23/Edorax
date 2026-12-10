import type { CatalogCourseSummary } from "@/shared/api/catalog";
import { serverApiFetch } from "@/lib/api-server";
import { buildLlmsTxt } from "@/lib/geo";

export const dynamic = "force-dynamic";

export async function GET() {
  let courses: CatalogCourseSummary[] = [];
  try {
    const res = await serverApiFetch<{ courses: CatalogCourseSummary[] }>("/api/v1/catalog", { token: null });
    courses = res.courses;
  } catch {
    // Keep serving core documentation and links even if the API is temporarily unreachable.
  }

  return new Response(buildLlmsTxt(courses), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900",
    },
  });
}
