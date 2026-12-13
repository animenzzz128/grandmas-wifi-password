/**
 * Brotli and gzip copies of the built web files (12-13, phones). Fly's proxy compresses JS and CSS but not the 3D
 * models (model/gltf-binary): 奶奶's room went out as 2 MB where Brotli makes it ~0.5 MB. The server sends these
 * copies when the browser accepts them (serveStatic precompressed, apps/server/src/main.ts).
 *
 *   node tools/precompress.mjs apps/web/dist
 *
 * Writes <file>.br and <file>.gz next to each model, script, style and data file, only when it saves at least 10%.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";

const root = process.argv[2] ?? "apps/web/dist";
const WORTH = /\.(glb|gltf|bin|js|mjs|css|json|svg|html|ttf|otf|txt|webmanifest)$/i;

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (WORTH.test(name)) yield p;
  }
}

let before = 0;
let after = 0;
for (const file of files(root)) {
  const raw = readFileSync(file);
  if (raw.length < 1024) continue;
  const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  const gz = gzipSync(raw, { level: 9 });
  before += raw.length;
  after += Math.min(raw.length, br.length);
  if (br.length < raw.length * 0.9) writeFileSync(`${file}.br`, br);
  if (gz.length < raw.length * 0.9) writeFileSync(`${file}.gz`, gz);
}
console.log(`precompressed ${root}: ${(before / 1e6).toFixed(2)} MB → ${(after / 1e6).toFixed(2)} MB with Brotli`);
