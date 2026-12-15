import { describe, it, expect, beforeEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { isZoneActive, cadProvider, reloadCadZones } from "./provider-cad.js";

describe("CAD RFZ provider", () => {
  it("parses effectiveDateTime windows", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    expect(isZoneActive("02/07/2022 00:00 - until further notice", now)).toBe(true);
    expect(isZoneActive("01/01/2026 00:00 - 05/01/2026 23:59", now)).toBe(false);
    expect(isZoneActive("10/12/2026 00:00 - 20/12/2026 23:59", now)).toBe(true);
    expect(isZoneActive("01/01/2027 00:00 - 02/01/2027 00:00", now)).toBe(false);
    expect(isZoneActive(undefined, now)).toBe(true);
  });

  it("filters active zones by bbox and dedupes", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cad-rfz-"));
    const file = path.join(dir, "cad-rfz.geojson");
    const poly = {
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [114.0, 22.3],
            [114.1, 22.3],
            [114.1, 22.4],
            [114.0, 22.4],
            [114.0, 22.3],
          ],
        ],
      },
      properties: { name: "Test Zone", effectiveDateTime: "02/07/2022 00:00 - until further notice" },
    };
    const expired = {
      ...poly,
      properties: { name: "Old Zone", effectiveDateTime: "01/01/2020 00:00 - 02/01/2020 00:00" },
    };
    const far = {
      ...poly,
      properties: { name: "Far Zone", effectiveDateTime: "02/07/2022 00:00 - until further notice" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [120.0, 30.0],
            [120.1, 30.0],
            [120.1, 30.1],
            [120.0, 30.1],
            [120.0, 30.0],
          ],
        ],
      },
    };
    fs.writeFileSync(
      file,
      JSON.stringify({ type: "FeatureCollection", features: [poly, poly, expired, far] }),
    );
    process.env.CAD_RFZ_PATH = file;
    reloadCadZones();
    const zones = await cadProvider.fetchZones({ south: 22.2, west: 113.9, north: 22.5, east: 114.2 });
    expect(zones.length).toBe(1);
    expect(zones[0].name).toBe("Test Zone");
    expect(zones[0].severity).toBe("prohibited");
    expect(zones[0].source).toBe("cad");
    delete process.env.CAD_RFZ_PATH;
    reloadCadZones();
  });
});
