import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const PUBLIC_PATHS = [
  "/",
  "/about",
  "/catalog",
  "/learn",
  "/labs",
  "/features",
  "/guides",
  "/integrations",
  "/llms.txt",
  "/feed.xml",
  "/ai/",
  "/.well-known/",
];

const PRIVATE_PATHS = [
  "/api/",
  "/courses/",
  "/dashboard",
  "/my-courses",
  "/my-questions",
  "/progress",
  "/settings",
  "/notifications",
  "/workspace",
  "/admin",
  "/enroll/",
  "/zz-",
];

const AI_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "Google-Extended",
  "Applebot",
];

// Search and AI engines may read public pages and discovery files. Everything behind a sign-in
// stays out of the index. Sign-in and sign-up pages keep noindex so crawlers drop them.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: PUBLIC_PATHS,
        disallow: PRIVATE_PATHS,
      },
      ...AI_BOTS.map((userAgent) => ({
        userAgent,
        allow: PUBLIC_PATHS,
        disallow: PRIVATE_PATHS,
      })),
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
