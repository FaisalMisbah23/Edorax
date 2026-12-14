import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

// The API runs as a separate service (see docs/phases/backend-split.mdx). Browser
// code keeps calling same-origin paths; Next.js proxies them to API_URL and forwards
// cookies, so the session works without CORS or token handling in the browser.
const apiUrl = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");

const nextConfig: NextConfig = {
  transpilePackages: ['@buildment/learning-ui'],
  // Next streams page titles and descriptions into the body unless the visitor is on this list, and
  // its default list leaves out Googlebot. Course pages (which load data first) then had no title or
  // description in <head> for Google. Search crawlers get them in <head>, like the other pages.
  htmlLimitedBots: new RegExp(`Googlebot|${HTML_LIMITED_BOT_UA_RE.source}`, "i"),
  // Self-contained server for the Docker image (frontend/Dockerfile); no effect on `next dev`.
  output: process.env.NETLIFY ? undefined : "standalone",
  // This folder is the whole app (the API's contract code is copied into src/shared), so
  // Turbopack's root is this directory even inside the larger repository.
  turbopack: {
    root: __dirname,
  },
  // Mermaid is loaded as a static script from /vendor/mermaid.min.js — never bundle it.
  serverExternalPackages: ["mermaid"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
    ],
  },
  async headers() {
    return [
      // Browsers must check for a changed worker on every app launch so PWA
      // updates roll out promptly instead of being held by a CDN cache.
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        source: "/.well-known/ai.txt",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Content-Security-Policy", value: "default-src 'none'; sandbox" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/video/:path*",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
    ];
  },
  async redirects() {
    // The Listen area became Audiobooks; old links and bookmarks land on the shelf.
    return [
      // The bare domain sends visitors to www. Vercel did this at the domain level; other hosts
      // (Cloudflare Workers) need it here.
      {
        source: "/:path*",
        has: [{ type: "host", value: "edorax.com" }],
        destination: "https://www.edorax.com/:path*",
        permanent: true,
      },
      { source: "/listen",destination: "/audiobooks", permanent: true },
      { source: "/listen/:path*", destination: "/audiobooks", permanent: true },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [],
      // `fallback` runs after app routes, so Auth.js's /api/auth/[...nextauth] still wins.
      fallback: [
        { source: "/api/v1/:path*", destination: `${apiUrl}/api/v1/:path*` },
        { source: "/integrations/v1/:path*", destination: `${apiUrl}/integrations/v1/:path*` },
        { source: "/integrations/v1", destination: `${apiUrl}/integrations/v1` },
        // The live notification stream (SSE, /api/v1/notifications/stream) needs no route of its
        // own: the /api/v1 rule above forwards it. The API sends a comment every 20 s, which keeps
        // it inside this proxy's 30 s idle timeout.
      ],
    };
  },
};

// Only wraps the build with Sentry's webpack plugin (sourcemap upload, etc.) when a DSN
// is actually configured, so `pnpm build` works with zero Sentry setup in local dev.
export default process.env.SENTRY_DSN
  ? withSentryConfig(nextConfig, {
      silent: true,
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      disableLogger: true,
    })
  : nextConfig;
