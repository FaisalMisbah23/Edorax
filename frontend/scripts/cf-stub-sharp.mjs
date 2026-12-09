// Cloudflare Workers build step (run after `next build`, before `opennextjs-cloudflare build --skipNextBuild`).
// Next traces the native image library sharp into .next/standalone, but it cannot load on Workers
// and its dynamic requires stop the worker bundle from building. Nothing on the request path needs
// it (certificate and Open Graph images use next/og), so its entry files are replaced with a stub
// that throws if anything ever loads it.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(".next/standalone");
const STUB_CJS = 'throw new Error("sharp is not available on Cloudflare Workers");\n';
const STUB_MJS = `${STUB_CJS}export default undefined;\n`;

function* sharpDirs(dir, depth = 0) {
  if (depth > 8 || !existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    if (entry.name === "sharp" && path.basename(dir) === "node_modules") yield full;
    else if (entry.name === "node_modules" || entry.name === ".pnpm" || dir.endsWith(".pnpm") || entry.name.startsWith("sharp@"))
      yield* sharpDirs(full, depth + 1);
  }
}

let stubbed = 0;
for (const dir of sharpDirs(root)) {
  for (const file of ["index.cjs", "sharp.cjs", "index.mjs", "sharp.mjs"]) {
    const target = path.join(dir, "dist", file);
    if (!existsSync(target)) continue;
    writeFileSync(target, file.endsWith(".mjs") ? STUB_MJS : STUB_CJS);
    stubbed += 1;
  }
}
console.log(`cf-stub-sharp: stubbed ${stubbed} sharp entry files`);
