import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Cloudflare Workers build through OpenNext (`pnpm cf:build`, `pnpm cf:deploy`). See wrangler.jsonc.
const config = defineCloudflareConfig({});

type ProxyEvent = { url: string; headers: Record<string, string>; method: string; body?: BodyInit };

/**
 * The /api/v1 and /integrations/v1 rewrites in next.config.ts proxy to the API. OpenNext's
 * default proxy uses fetch, which follows redirects on the server, so the browser never sees the
 * API's 302s (Google sign-in, magic links) and the API's cookies set on those responses are lost.
 * This proxy passes redirects and every Set-Cookie header back to the browser unchanged.
 */
const manualRedirectProxy = {
  name: "fetch-proxy-manual-redirect",
  proxy: async ({ url, headers: eventHeaders, method, body }: ProxyEvent) => {
    const headers = Object.fromEntries(
      Object.entries(eventHeaders).filter(([key]) => !["cf-connecting-ip", "x-forwarded-host"].includes(key.toLowerCase())),
    );
    if (eventHeaders.host) headers["x-forwarded-host"] = eventHeaders.host;
    const response = await fetch(url, { method, headers, body, redirect: "manual" });
    const responseHeaders: Record<string, string | string[]> = {};
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() !== "set-cookie") responseHeaders[key] = value;
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) responseHeaders["set-cookie"] = cookies;
    return {
      type: "core" as const,
      headers: responseHeaders,
      statusCode: response.status,
      isBase64Encoded: true,
      body: response.body ?? new ReadableStream({ start: (controller) => controller.close() }),
    };
  },
};

const loadProxy = async () => manualRedirectProxy;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(config.default.override as any).proxyExternalRequest = loadProxy;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
if (config.middleware?.override) (config.middleware.override as any).proxyExternalRequest = loadProxy;

export default config;
