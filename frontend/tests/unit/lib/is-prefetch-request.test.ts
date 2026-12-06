import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPrefetchRequest } from "../../../src/lib/is-prefetch-request";

describe("isPrefetchRequest", () => {
  it("detects Next.js router and segment prefetches", () => {
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "next-router-prefetch": "1" } }))).toBe(true);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "next-router-segment-prefetch": "/_tree" } }))).toBe(true);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "x-middleware-prefetch": "1" } }))).toBe(true);
  });

  it("detects browser speculation prefetch, prerender, and preview headers", () => {
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "sec-purpose": "prefetch" } }))).toBe(true);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "sec-purpose": "prefetch;prerender" } }))).toBe(true);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { purpose: "prefetch" } }))).toBe(true);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "x-purpose": "preview" } }))).toBe(true);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "x-moz": "prefetch" } }))).toBe(true);
  });

  it("allows real user navigations and post-auth redirects", () => {
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html"))).toBe(false);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" } }))).toBe(false);
    expect(isPrefetchRequest(new Request("https://edorax.com/enroll/html", { headers: { rsc: "1" } }))).toBe(false);
  });
});

describe("no prefetched <Link> targets /enroll/", () => {
  function walkTsx(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walkTsx(full));
      else if (entry.name.endsWith(".tsx")) out.push(full);
    }
    return out;
  }

  it("never renders a Next.js <Link> directly to /enroll/<slug>", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const offenders: string[] = [];
    for (const file of walkTsx(srcDir)) {
      const content = fs.readFileSync(file, "utf8");
      // Match `<Link ... href="/enroll/..."` or `href={`/enroll/...` (ignore `/signup?redirectTo=...`).
      if (/<Link\b[^>]*\bhref=\s*(?:["'`]\/enroll\/|\{\s*`\/enroll\/)/.test(content)) {
        offenders.push(path.relative(srcDir, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
