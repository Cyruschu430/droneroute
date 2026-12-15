#!/usr/bin/env node
/**
 * Convert an Esri ASCII Grid (LandsD DTM 25 m .asc) into the compact binary
 * the backend terrain sampler reads: dtm.json (header) + dtm.f32 (Float32LE,
 * row-major, row 0 = north edge).
 *
 * Usage: node scripts/dtm-to-bin.mjs <input.asc> [outDir]
 */
import fs from "node:fs";
import path from "node:path";

const input = process.argv[2];
const outDir = process.argv[3] || path.resolve("data");
if (!input || !fs.existsSync(input)) {
  console.error("Usage: node scripts/dtm-to-bin.mjs <input.asc> [outDir]");
  process.exit(1);
}

const raw = fs.readFileSync(input, "utf8");
// Header = first 6 lines (ncols/nrows/xllcorner/yllcorner/cellsize/nodata)
let pos = 0;
const header = {};
for (let i = 0; i < 6; i++) {
  const nl = raw.indexOf("\n", pos);
  const line = raw.slice(pos, nl).trim();
  pos = nl + 1;
  const [k, v] = line.split(/\s+/);
  const key = k.toLowerCase();
  header[key] =
    key === "ncols" || key === "nrows" ? Number(v) : parseFloat(v);
}
const { ncols, nrows, xllcorner, yllcorner, cellsize } = header;
const nodata = header.nodata_value ?? -9999;
if (!ncols || !nrows) {
  console.error("Bad ASCII grid header:", header);
  process.exit(1);
}

const data = new Float32Array(ncols * nrows);
data.fill(nodata);
const nums = raw.slice(pos).match(/-?\d+(\.\d+)?([eE][-+]?\d+)?/g) || [];
if (nums.length < ncols * nrows) {
  console.error(
    `Expected ${ncols * nrows} cells, found ${nums.length} — file truncated?`,
  );
  process.exit(1);
}
for (let i = 0; i < ncols * nrows; i++) data[i] = Number(nums[i]);

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "dtm.f32"), Buffer.from(data.buffer));
fs.writeFileSync(
  path.join(outDir, "dtm.json"),
  JSON.stringify(
    {
      ncols,
      nrows,
      xllcorner,
      yllcorner,
      cellsize,
      nodata,
      source: path.basename(input),
    },
    null,
    2,
  ),
);
console.log(
  `dtm: ${ncols}x${nrows} cells (${(ncols * nrows * 4 / 1e6).toFixed(1)} MB) → ${outDir}`,
);
