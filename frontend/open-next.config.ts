import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Cloudflare Workers build through OpenNext (`pnpm cf:build`, `pnpm cf:deploy`). See wrangler.jsonc.
// The build also runs scripts/cf-patch-proxy.mjs, which makes the API proxy pass redirects through.
export default defineCloudflareConfig({});
