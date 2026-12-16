import { Router } from "express";
import { airspaceLimiter } from "../middleware/rateLimit.js";

/**
 * GET /api/geocode/places?q=太平山
 *
 * Place-name search fallback for the map search box. HK Address Lookup (ALS)
 * only covers addresses/buildings/streets; this proxies Photon (OpenStreetMap,
 * keyless) with a Kowloon bias and keeps only results inside Hong Kong.
 * Results are cached for 10 minutes.
 */
export const geocodeRoutes = Router();

const PHOTON = "https://photon.komoot.io/api/";
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 100;
const cache = new Map<string, { expires: number; body: unknown }>();

// Rough HK bounds (lng/lat)
const HK = { minLng: 113.8, maxLng: 114.45, minLat: 22.12, maxLat: 22.58 };

geocodeRoutes.get("/places", airspaceLimiter, async (req, res) => {
  const q = String(req.query.q ?? "").trim().slice(0, 80);
  if (!q) {
    res.json({ places: [] });
    return;
  }
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    res.json(hit.body);
    return;
  }
  try {
    const url =
      `${PHOTON}?q=${encodeURIComponent(q)}&lat=22.32&lon=114.17&limit=8`;
    const resp = await fetch(url, {
      headers: { "User-Agent": "MissionGridHK/1.0 (cyrus738@gmail.com)" },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) throw new Error(`Photon HTTP ${resp.status}`);
    const data = (await resp.json()) as {
      features?: {
        geometry?: { coordinates?: number[] };
        properties?: Record<string, unknown>;
      }[];
    };
    const seen = new Set<string>();
    const places: {
      label: string;
      sub: string;
      lng: number;
      lat: number;
      kind: string;
    }[] = [];
    for (const f of data.features ?? []) {
      const coords = f.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;
      const [lng, lat] = coords;
      if (
        lng < HK.minLng || lng > HK.maxLng || lat < HK.minLat || lat > HK.maxLat
      )
        continue;
      const p = f.properties ?? {};
      const name = String(p.name ?? "").trim();
      if (!name) continue;
      const dedupe = `${name}|${lng.toFixed(3)}|${lat.toFixed(3)}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      const sub = [
        p.street,
        p.district,
        p.city,
        p.county,
      ]
        .map((v) => (typeof v === "string" ? v.trim() : ""))
        .filter((v) => v && v !== "Hong Kong" && v !== "Hong Kong SAR")
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(" · ");
      const kindRaw = String(p.osm_value ?? p.type ?? "place");
      const kind =
        kindRaw === "peak" ? "Peak" : kindRaw === "attraction" || kindRaw === "viewpoint" ? "Attraction" : "Place";
      places.push({ label: name, sub: sub || "Hong Kong", lng, lat, kind });
      if (places.length >= 8) break;
    }
    const body = { places };
    if (cache.size >= CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { expires: Date.now() + CACHE_TTL_MS, body });
    res.json(body);
  } catch (err) {
    console.error("geocode places error:", err);
    res.status(502).json({ error: "Place search unavailable" });
  }
});
