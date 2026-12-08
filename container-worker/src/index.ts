import { Container, getContainer } from "@cloudflare/containers";

type Env = { WEB_APP: DurableObjectNamespace<WebApp> };

/** The Next.js standalone server from frontend/Dockerfile, listening on port 3000. */
export class WebApp extends Container<Env> {
  defaultPort = 3000;
  // Cost: memory is billed while the container runs. It sleeps after an hour with no visitors,
  // and the next visitor then waits a few seconds for it to start.
  sleepAfter = "1h";
  envVars = {
    API_URL: "https://api.edorax.com",
    APP_URL: "https://www.edorax.com",
    NARRATION_BASE_URL: "https://audio.edorax.com",
    NODE_ENV: "production",
    HOSTNAME: "0.0.0.0",
    PORT: "3000",
  };
}

const API_ORIGIN = "https://api.edorax.com";
const API_PATHS = [/^\/api\/v1(\/|$)/, /^\/integrations\/v1(\/|$)/];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // The bare domain always goes to www first, API paths included. Google sends sign-in
    // callbacks to https://edorax.com/api/v1/auth/google/callback, and the session state cookie
    // was set on www, so the callback must land there (Vercel did this redirect for us).
    if (url.hostname === "edorax.com") {
      return Response.redirect(`https://www.edorax.com${url.pathname}${url.search}`, 308);
    }
    // API traffic goes straight from this worker to the API, as the rewrites in next.config.ts
    // would do from the container. The container then only renders pages, and Auth.js-style
    // routes of the web app itself (/api/auth) still reach it. Redirects and cookies pass through.
    if (!url.pathname.startsWith("/api/auth") && API_PATHS.some((pattern) => pattern.test(url.pathname))) {
      const headers = new Headers(request.headers);
      headers.set("x-forwarded-host", url.host);
      return fetch(new Request(`${API_ORIGIN}${url.pathname}${url.search}`, { method: request.method, headers, body: request.body, redirect: "manual" }));
    }
    // One container only (every extra instance doubles the memory bill). While it starts (after a
    // sleep or a new deploy) Cloudflare answers 503 "no Container instance available", so retry.
    const container = getContainer(env.WEB_APP);
    const body = request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer();
    let response = await container.fetch(new Request(request, { body }));
    for (let attempt = 0; attempt < 12 && response.status === 503; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      response = await container.fetch(new Request(request, { body }));
    }
    return response;
  },
};
