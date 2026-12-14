import { DISCOVERY_SECURITY_HEADERS, buildLlmsTxt, discoveryCacheControl } from "@/lib/geo";
import { getHomeCatalogResult } from "@/lib/home-catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const { courses, failed } = await getHomeCatalogResult();

  return new Response(buildLlmsTxt(courses), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": discoveryCacheControl(failed),
      ...DISCOVERY_SECURITY_HEADERS,
    },
  });
}
