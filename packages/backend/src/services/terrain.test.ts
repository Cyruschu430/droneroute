import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

// terrain.ts caches the raster on first load, so set DTM_DIR before importing.
describe("HK DTM sampler", () => {
  let dir: string;
  let mod: typeof import("./terrain.js");

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dtm-"));
    const ncols = 3;
    const nrows = 3;
    const data = new Float32Array([
      1, 2, 3,
      4, 10, 6,
      7, 8, 9,
    ]);
    fs.writeFileSync(path.join(dir, "dtm.f32"), Buffer.from(data.buffer));
    fs.writeFileSync(
      path.join(dir, "dtm.json"),
      JSON.stringify({
        ncols,
        nrows,
        xllcorner: 114.0,
        yllcorner: 22.0,
        cellsize: 0.001,
        nodata: -9999,
      }),
    );
    process.env.DTM_DIR = dir;
    mod = await import("./terrain.js");
  });

  afterAll(() => {
    delete process.env.DTM_DIR;
  });

  it("samples the north-west cell and centre", () => {
    expect(mod.terrainReady()).toBe(true);
    // top-left cell centre (row 0 = north edge): lat 22.0025, lng 114.0005
    expect(mod.sampleElevation(22.0025, 114.0005)).toBeCloseTo(1, 5);
    expect(mod.sampleElevation(22.0015, 114.0015)).toBeCloseTo(10, 5);
    expect(mod.sampleElevation(21.9, 114.0)).toBeNull();
  });

  it("bilinear interpolates between cells", () => {
    const v = mod.sampleElevationBilinear(22.0015, 114.0015);
    expect(v).toBeCloseTo(10, 5);
    const mid = mod.sampleElevationBilinear(22.002, 114.001);
    expect(mid).not.toBeNull();
    expect(mid!).toBeGreaterThan(1);
    expect(mid!).toBeLessThan(10);
  });
});
