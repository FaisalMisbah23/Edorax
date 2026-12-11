import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getAiFaq } from "@/app/ai/faq.json/route";
import { GET as getAiService } from "@/app/ai/service.json/route";
import { GET as getAiSummary } from "@/app/ai/summary.json/route";
import { GET as getFeedXml } from "@/app/feed.xml/route";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { DISCOVERY_SECURITY_HEADERS } from "@/lib/geo";
import * as homeCatalog from "@/lib/home-catalog";
import type { CatalogCourseSummary } from "@/shared/api/catalog";

const sampleCourse: CatalogCourseSummary = {
  id: "c-1",
  slug: "system-design",
  title: "System Design & Scaling",
  description: "Learn caching, sharding & replication by building live simulations.",
  coverUrl: null,
  difficulty: "Medium",
  estimatedHours: 24,
  category: "TECH",
  subcategory: "Architecture",
  tags: ["distributed-systems"],
  pricingType: "PAID",
  priceCents: 1000,
  currency: "usd",
  projectGoal: "Design scalable web services",
  instructorName: "Edorax",
  moduleCount: 6,
  chapterCount: 40,
  ratingAverage: 4.8,
  ratingCount: 12,
  enrollmentLifecycle: null,
};

function expectSecurityHeaders(headers: Headers) {
  for (const [key, value] of Object.entries(DISCOVERY_SECURITY_HEADERS)) {
    expect(headers.get(key)).toBe(value);
  }
}

describe("discovery route handlers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    homeCatalog.resetHomeCatalogCacheForTests();
  });

  it("sets security and public cache headers when catalog fetch succeeds", async () => {
    vi.spyOn(homeCatalog, "getHomeCatalogResult").mockResolvedValue({ courses: [sampleCourse], failed: false });

    const [llmsRes, feedRes, summaryRes, faqRes, serviceRes] = await Promise.all([
      getLlmsTxt(),
      getFeedXml(),
      getAiSummary(),
      getAiFaq(),
      getAiService(),
    ]);

    for (const res of [llmsRes, feedRes, summaryRes, faqRes, serviceRes]) {
      expect(res.status).toBe(200);
      expectSecurityHeaders(res.headers);
    }

    expect(llmsRes.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=900");
    expect(feedRes.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=900");
    expect(summaryRes.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=900");
    expect(faqRes.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=3600");
    expect(serviceRes.headers.get("Cache-Control")).toBe("public, max-age=300, s-maxage=3600");
  });

  it("disables shared CDN caching with no-store when catalog fetch fails", async () => {
    vi.spyOn(homeCatalog, "getHomeCatalogResult").mockResolvedValue({ courses: [], failed: true });

    const [llmsRes, feedRes, summaryRes] = await Promise.all([
      getLlmsTxt(),
      getFeedXml(),
      getAiSummary(),
    ]);

    for (const res of [llmsRes, feedRes, summaryRes]) {
      expect(res.status).toBe(200);
      expectSecurityHeaders(res.headers);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});

describe("getHomeCatalogResult caching & coalescing", () => {
  beforeEach(() => {
    homeCatalog.resetHomeCatalogCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    homeCatalog.resetHomeCatalogCacheForTests();
  });

  it("coalesces concurrent requests and reuses TTL cache", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { courses: [sampleCourse] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const [a, b, c] = await Promise.all([
      homeCatalog.getHomeCatalogResult(),
      homeCatalog.getHomeCatalogResult(),
      homeCatalog.getHomeCatalogResult(),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.failed).toBe(false);
    expect(a.courses).toHaveLength(1);
    expect(b.courses).toEqual(a.courses);
    expect(c.courses).toEqual(a.courses);

    const cached = await homeCatalog.getHomeCatalogResult();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cached.failed).toBe(false);
    expect(cached.courses).toHaveLength(1);
  });

  it("backs off on failed upstream fetch instead of hammering the API", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("Too Many Requests", { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    const first = await homeCatalog.getHomeCatalogResult();
    const second = await homeCatalog.getHomeCatalogResult();

    expect(first).toEqual({ courses: [], failed: true });
    expect(second).toEqual({ courses: [], failed: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
