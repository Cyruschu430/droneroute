/**
 * HK DTM (LandsD 25 m) sampler.
 *
 * The raster is converted once by `scripts/dtm-to-bin.mjs` into `data/dtm.json`
 * (header) + `data/dtm.f32` (Float32LE, row-major, row 0 = north edge), then
 * memory-mapped-ish via readFileSync on first sample. Bilinear interpolation.
 */

import fs from "fs";
import path from "path";

interface DtmHeader {
  ncols: number;
  nrows: number;
  xllcorner: number;
  yllcorner: number;
  cellsize: number;
  nodata: number;
}

let loaded: { header: DtmHeader; data: Float32Array } | null = null;

function files(): { json: string; bin: string } {
  const dir = process.env.DTM_DIR || path.resolve(process.cwd(), "data");
  return { json: path.join(dir, "dtm.json"), bin: path.join(dir, "dtm.f32") };
}

function load(): { header: DtmHeader; data: Float32Array } | null {
  if (loaded) return loaded;
  const { json, bin } = files();
  if (!fs.existsSync(json) || !fs.existsSync(bin)) return null;
  const header = JSON.parse(fs.readFileSync(json, "utf8")) as DtmHeader;
  const buf = fs.readFileSync(bin);
  const data = new Float32Array(
    buf.buffer,
    buf.byteOffset,
    Math.floor(buf.byteLength / 4),
  );
  loaded = { header, data };
  return loaded;
}

/** Nearest-cell elevation in metres, or null when outside the grid / nodata. */
export function sampleElevation(lat: number, lng: number): number | null {
  const d = load();
  if (!d) return null;
  const { ncols, nrows, xllcorner, yllcorner, cellsize, nodata } = d.header;
  const colF = (lng - xllcorner) / cellsize;
  const rowF = (yllcorner + nrows * cellsize - lat) / cellsize;
  const col = Math.floor(colF);
  const row = Math.floor(rowF);
  if (col < 0 || row < 0 || col >= ncols || row >= nrows) return null;
  const v = d.data[row * ncols + col];
  if (!Number.isFinite(v) || v === nodata) return null;
  return v;
}

/** Bilinear sample (falls back to nearest when a corner is nodata). */
export function sampleElevationBilinear(
  lat: number,
  lng: number,
): number | null {
  const d = load();
  if (!d) return null;
  const { ncols, nrows, xllcorner, yllcorner, cellsize, nodata } = d.header;
  const colF = (lng - xllcorner) / cellsize - 0.5;
  const rowF = (yllcorner + nrows * cellsize - lat) / cellsize - 0.5;
  const c0 = Math.floor(colF);
  const r0 = Math.floor(rowF);
  if (c0 < 0 || r0 < 0 || c0 + 1 >= ncols || r0 + 1 >= nrows)
    return sampleElevation(lat, lng);
  const at = (r: number, c: number): number => {
    const v = d.data[r * ncols + c];
    return !Number.isFinite(v) || v === nodata ? NaN : v;
  };
  const v00 = at(r0, c0),
    v01 = at(r0, c0 + 1),
    v10 = at(r0 + 1, c0),
    v11 = at(r0 + 1, c0 + 1);
  if ([v00, v01, v10, v11].some(Number.isNaN))
    return sampleElevation(lat, lng);
  const fx = colF - c0,
    fy = rowF - r0;
  const top = v00 * (1 - fx) + v01 * fx;
  const bot = v10 * (1 - fx) + v11 * fx;
  return top * (1 - fy) + bot * fy;
}

export function terrainReady(): boolean {
  return load() !== null;
}
