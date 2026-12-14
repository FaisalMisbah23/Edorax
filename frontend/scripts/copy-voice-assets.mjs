import fs from "node:fs";
import path from "node:path";

const pkgDist = path.join(process.cwd(), "node_modules/@sapphi-red/web-noise-suppressor/dist");
const destDir = path.join(process.cwd(), "public/vendor/rnnoise");

const files = [
  { src: path.join(pkgDist, "rnnoise/workletProcessor.js"), dest: path.join(destDir, "rnnoiseWorklet.js") },
  { src: path.join(pkgDist, "rnnoise.wasm"), dest: path.join(destDir, "rnnoise.wasm") },
  { src: path.join(pkgDist, "rnnoise_simd.wasm"), dest: path.join(destDir, "rnnoise_simd.wasm") },
];

if (!fs.existsSync(files[0].src)) {
  console.warn("copy-voice-assets: @sapphi-red/web-noise-suppressor dist not found, skipping");
  process.exit(0);
}

fs.mkdirSync(destDir, { recursive: true });
for (const file of files) {
  fs.copyFileSync(file.src, file.dest);
}
