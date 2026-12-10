import { describe, expect, it } from "vitest";
import {
  ABOUT_META_DESCRIPTION,
  HOME_FAQS,
  buildAboutJsonLd,
  buildAiFaqJson,
  buildAiServiceJson,
  buildAiSummaryJson,
  buildHomeJsonLd,
  buildLlmsTxt,
  buildRssFeedXml,
} from "@/lib/geo";
import { META_DESCRIPTION_MAX, META_DESCRIPTION_MIN } from "@/lib/seo";
import type { CatalogCourseSummary } from "@/shared/api/catalog";

const sampleCourses: CatalogCourseSummary[] = [
  {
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
    moduleCount: 6,
    chapterCount: 40,
    pricingType: "PAID",
    priceCents: 1000,
    currency: "usd",
    familySlug: "system-design",
    availableVariantSlugs: [],
    instructorName: "Edorax",
    coverAttribution: null,
    ratingAverage: 4.8,
    ratingCount: 12,
    projectGoal: "Design scalable web services",
    access: "none",
    enrolled: false,
    enrollmentStatus: null,
    progressPercent: 0,
  },
];

describe("geo metadata & discovery helpers", () => {
  it("keeps About page meta description within the 120-160 character SEO window", () => {
    expect(ABOUT_META_DESCRIPTION.length).toBeGreaterThanOrEqual(META_DESCRIPTION_MIN);
    expect(ABOUT_META_DESCRIPTION.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
  });

  it("emits complete JSON-LD entities on / and /about", () => {
    const home = buildHomeJsonLd();
    const types = home["@graph"].flatMap((node) => (Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]]));
    expect(types).toEqual(
      expect.arrayContaining([
        "WebSite",
        "Organization",
        "EducationalOrganization",
        "SoftwareApplication",
        "FAQPage",
        "VideoObject",
        "AudioObject",
      ]),
    );

    const org = home["@graph"].find(
      (node) => Array.isArray(node["@type"]) && node["@type"].includes("Organization"),
    ) as Record<string, unknown>;
    expect(org.sameAs).toContain("https://github.com/devweekends/Edorax");
    expect(org.contactPoint).toMatchObject({ "@type": "ContactPoint", email: "support@edorax.com" });

    const about = buildAboutJsonLd();
    expect(about["@graph"].some((n) => n["@type"] === "AboutPage")).toBe(true);
  });

  it("renders /llms.txt and /ai/*.json payloads with live courses and FAQs", () => {
    const txt = buildLlmsTxt(sampleCourses);
    expect(txt).toContain("# Edorax");
    expect(txt).toContain("/about");
    expect(txt).toContain("System Design & Scaling");
    expect(txt).toContain("https://www.edorax.com/catalog/system-design");
    for (const [q] of HOME_FAQS) expect(txt).toContain(q);

    const summary = buildAiSummaryJson(sampleCourses);
    expect(summary.courseCount).toBe(1);
    expect(summary.contactEmail).toBe("support@edorax.com");

    const faq = buildAiFaqJson();
    expect(faq.items).toHaveLength(HOME_FAQS.length);

    const service = buildAiServiceJson();
    expect(service.capabilities.length).toBeGreaterThan(0);
  });

  it("generates valid escaped RSS 2.0 XML", () => {
    const xml = buildRssFeedXml(sampleCourses);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain("<rss version=\"2.0\"");
    expect(xml).toContain("<title>System Design &amp; Scaling</title>");
    expect(xml).toContain("<link>https://www.edorax.com/catalog/system-design</link>");
  });
});
