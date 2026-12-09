// Cloudflare Workers build step (run after install, before the OpenNext build).
// The /api/v1 and /integrations/v1 rewrites in next.config.ts proxy to the API through OpenNext's
// fetch proxy, and fetch follows redirects on the server by default. The browser then never sees
// the API's 302s (Google sign-in, magic links), and cookies set on those responses are lost.
// OpenNext's config check only accepts its own "fetch" proxy, so its file is patched in place:
// redirects are passed back to the browser, and every Set-Cookie header is kept.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const TAIL = "@opennextjs/aws/dist/overrides/proxyExternalRequest/fetch.js";
const candidates = [path.join("node_modules", TAIL)];
if (existsSync("node_modules/.pnpm")) {
  for (const dir of readdirSync("node_modules/.pnpm")) {
    if (dir.startsWith("@opennextjs+aws@")) candidates.push(path.join("node_modules/.pnpm", dir, "node_modules", TAIL));
  }
}
const files = [...new Set(candidates.filter((file) => existsSync(file)))];
if (!files.length) throw new Error("cf-patch-proxy: OpenNext fetch proxy not found");
for (const file of files) patch(file);

function patch(file) {
let source = readFileSync(file, "utf8");
if (source.includes('redirect: "manual"')) {
  console.log("cf-patch-proxy: already patched");
} else {
  const before = "            body: body,\n        });";
  if (!source.includes(before)) throw new Error(`cf-patch-proxy: unexpected ${file}; check the OpenNext version`);
  source = source.replace(before, '            body: body,\n            redirect: "manual",\n        });');
  const cookies = "        const responseHeaders = {};\n        response.headers.forEach((value, key) => {";
  if (!source.includes(cookies)) throw new Error(`cf-patch-proxy: unexpected headers code in ${file}`);
  source = source.replace(
    cookies,
    '        const responseHeaders = {};\n        const setCookies = response.headers.getSetCookie?.() ?? [];\n        if (setCookies.length) responseHeaders["set-cookie"] = setCookies;\n        response.headers.forEach((value, key) => {\n            if (setCookies.length && key.toLowerCase() === "set-cookie") return;',
  );
  writeFileSync(file, source);
  console.log(`cf-patch-proxy: patched ${path.relative(process.cwd(), file)}`);
}
}
