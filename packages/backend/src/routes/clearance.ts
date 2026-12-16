import { Router } from "express";
import { airspaceLimiter } from "../middleware/rateLimit.js";

/**
 * GET /api/clearance/buildings?bbox=w,s,e,n
 *
 * Proxies the CSDI "Building" FeatureServer (LandsD, building footprints with
 * TopHeight / BaseHeight / Storeys) and returns a compact GeoJSON
 * FeatureCollection for the requested bbox. Results are cached in memory for
 * 10 minutes (keyed on the rounded bbox).
 */
export const clearanceRoutes = Router();

const UPSTREAM =
  "https://portal.csdi.gov.hk/server/rest/services/common/landsd_rcd_1637211194312_35158/FeatureServer/0/query";
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 40;
const PAGE = 1000;
const MAX_PAGES = 6;

interface CacheEntry {
  expires: number;
  body: unknown;
}
const cache = new Map<string, CacheEntry>();

function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && v !== null && v !== "" ? n : null;
}

clearanceRoutes.get("/buildings", airspaceLimiter, async (req, res) => {
  const raw = String(req.query.bbox ?? "");
  const parts = raw.split(",").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    res.status(400).json({ error: "bbox=minLng,minLat,maxLng,maxLat required" });
    return;
  }
  const [w, s, e, n] = parts;
  // ponytail: cap a 0.15° (~15 km) box and 6000 features per query — enough for
  // district-scale survey areas; whole-HK pulls need vector tiles.
  if (e - w > 0.15 || n - s > 0.15) {
    res.status(400).json({ error: "bbox too large (max 0.15°)" });
    return;
  }
  const key = parts.map((v) => v.toFixed(4)).join(",");
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    res.json(hit.body);
    return;
  }

  try {
    const features: unknown[] = [];
    let offset = 0;
    let truncated = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({
        where: "1=1",
        geometry: `${w},${s},${e},${n}`,
        geometryType: "esriGeometryEnvelope",
        inSR: "4326",
        spatialRel: "esriSpatialRelIntersects",
        outFields:
          "BuildingNameEN,BuildingNameTC,BuildingBlockType,TopHeight,BaseHeight,Storeys",
        returnGeometry: "true",
        outSR: "4326",
        resultOffset: String(offset),
        resultRecordCount: String(PAGE),
        f: "json",
      });
      const resp = await fetch(`${UPSTREAM}?${params.toString()}`, {
        headers: { "User-Agent": "Mozilla/5.0 (droneroute-hk clearance)" },
        signal: AbortSignal.timeout(25000),
      });
      if (!resp.ok) throw new Error(`CSDI HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        features?: {
          attributes?: Record<string, unknown>;
          geometry?: { rings?: number[][][] };
        }[];
        exceededTransferLimit?: boolean;
        error?: unknown;
      };
      if (data.error) throw new Error(`CSDI error: ${JSON.stringify(data.error).slice(0, 200)}`);
      const list = data.features ?? [];
      for (const f of list) {
        const a = f.attributes ?? {};
        const rings = f.geometry?.rings;
        if (!rings || rings.length === 0) continue;
        features.push({
          type: "Feature",
          properties: {
            name: (a.BuildingNameEN as string) || (a.BuildingNameTC as string) || null,
            kind: a.BuildingBlockType ?? null,
            topHeight: num(a.TopHeight),
            baseHeight: num(a.BaseHeight),
            storeys: num(a.Storeys),
          },
          geometry: { type: "Polygon", coordinates: rings },
        });
      }
      if (!data.exceededTransferLimit || list.length < PAGE) break;
      offset += PAGE;
      if (page === MAX_PAGES - 1) truncated = true;
    }
    const body = { count: features.length, features, truncated };
    if (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { expires: Date.now() + CACHE_TTL_MS, body });
    res.json(body);
  } catch (err) {
    console.error("clearance buildings error:", err);
    res.status(502).json({ error: "Building dataset unavailable" });
  }
});
