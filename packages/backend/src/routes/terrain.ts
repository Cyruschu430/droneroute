import { Router } from "express";
import { sampleElevationBilinear, terrainReady } from "../services/terrain.js";

export const terrainRoutes = Router();

/**
 * POST /api/terrain  body: { pts: [[lat, lng], ...] }  (max 500)
 * → { elevations: (number | null)[] }
 */
terrainRoutes.post("/terrain", (req, res) => {
  const pts = (req.body as { pts?: unknown })?.pts;
  if (!Array.isArray(pts) || pts.length === 0) {
    res.status(400).json({ error: "Body must be { pts: [[lat, lng], ...] }" });
    return;
  }
  if (pts.length > 500) {
    res.status(400).json({ error: "Too many points (max 500)" });
    return;
  }
  if (!terrainReady()) {
    res.status(503).json({ error: "Terrain raster not installed on the server" });
    return;
  }
  const elevations = pts.map((p) => {
    if (!Array.isArray(p) || p.length < 2) return null;
    const lat = Number(p[0]);
    const lng = Number(p[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return sampleElevationBilinear(lat, lng);
  });
  res.json({ elevations });
});

terrainRoutes.get("/terrain/health", (_req, res) => {
  res.json({ ready: terrainReady() });
});
