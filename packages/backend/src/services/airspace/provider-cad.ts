/**
 * CAD (Hong Kong) airspace provider — Restricted Flying Zones (RFZ) designated
 * under the Small Unmanned Aircraft Order (Cap. 448G).
 *
 * Data comes from the local snapshot written by `scripts/refresh-cad-rfz.mjs`
 * (daily cron pulls the eSUA Drone Map) — no network call at request time.
 * Zones whose `effectiveDateTime` window no longer covers "now" are dropped.
 *
 * ponytail: bbox test only (client does the exact point/segment test); all RFZ
 * are `prohibited` because flying inside one requires CAD permission.
 */

import fs from "fs";
import path from "path";
import type { AirspaceProvider, AirspaceZone, BBox } from "./types.js";

const DEFAULT_PATH = "data/cad-rfz.geojson";

interface CadFeature {
  type: "Feature";
  geometry: { type: string; coordinates: unknown };
  properties?: {
    name?: string;
    effectiveDateTime?: string;
    description2?: string;
  };
}

interface Snapshot {
  type: "FeatureCollection";
  fetchedAt?: string;
  features: CadFeature[];
}

let cache: { mtimeMs: number; zones: AirspaceZone[] } | null = null;

function rfzPath(): string {
  return process.env.CAD_RFZ_PATH || path.resolve(process.cwd(), DEFAULT_PATH);
}

function decode(s: string): string {
  return s
    .replace(/&rsquo;/g, "\u2019")
    .replace(/&lsquo;/g, "\u2018")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/** Parse "DD/MM/YYYY HH:mm" in Hong Kong time (UTC+8). */
function parseHk(s: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const [, dd, mm, yyyy, hh, mi] = m;
  return new Date(
    Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh) - 8, Number(mi)),
  );
}

/**
 * "02/07/2022 00:00 - until further notice"  → active from start
 * "01/01/2026 00:00 - 05/01/2026 23:59"      → active only inside the window
 * Anything unparseable → treated as active (never silently drop a zone).
 */
export function isZoneActive(
  effective: string | undefined,
  now: Date = new Date(),
): boolean {
  if (!effective) return true;
  const parts = effective.split(" - ");
  if (parts.length !== 2) return true;
  const start = parseHk(parts[0]);
  if (!start) return true;
  if (start.getTime() > now.getTime()) return false;
  if (/until further notice/i.test(parts[1])) return true;
  const end = parseHk(parts[1]);
  if (!end) return true;
  return now.getTime() <= end.getTime();
}

function geometryBBox(geometry: { type: string; coordinates: unknown }): BBox | null {
  let south = 90,
    north = -90,
    west = 180,
    east = -180,
    seen = false;
  const visit = (v: unknown): void => {
    if (!Array.isArray(v)) return;
    if (typeof v[0] === "number" && typeof v[1] === "number") {
      const [lng, lat] = v as [number, number];
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      seen = true;
      return;
    }
    for (const item of v) visit(item);
  };
  visit(geometry.coordinates);
  return seen ? { south, west, north, east } : null;
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

let boxes = new Map<string, BBox>();

function loadSnapshot(): { zones: AirspaceZone[]; boxes: Map<string, BBox> } {
  const file = rfzPath();
  let stat: fs.Stats;
  try {
    stat = fs.statSync(file);
  } catch {
    cache = null;
    boxes = new Map();
    return { zones: [], boxes };
  }
  if (cache && cache.mtimeMs === stat.mtimeMs) {
    return { zones: cache.zones, boxes };
  }
  const snapshot = JSON.parse(fs.readFileSync(file, "utf8")) as Snapshot;
  const zones: AirspaceZone[] = [];
  boxes = new Map();
  const seen = new Set<string>();
  for (const f of snapshot.features ?? []) {
    const props = f.properties ?? {};
    const name = decode(props.name ?? "RFZ");
    if (!isZoneActive(props.effectiveDateTime)) continue;
    const geom = f.geometry;
    if (!geom || (geom.type !== "Polygon" && geom.type !== "MultiPolygon")) continue;
    const bbox = geometryBBox(geom);
    if (!bbox) continue;
    // eSUA ships a couple of duplicate entries — same name + same bbox = same zone.
    const key = `${name}|${bbox.south.toFixed(6)}|${bbox.west.toFixed(6)}|${bbox.north.toFixed(6)}|${bbox.east.toFixed(6)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = `cad-${slug(name)}`;
    zones.push({
      id,
      name,
      severity: "prohibited",
      geometry: geom as unknown as Record<string, unknown>,
      description:
        "Restricted flying zone designated under Cap. 448G (Small Unmanned Aircraft Order). " +
        "Flight inside an RFZ is an Advanced Operation requiring prior permission from CAD." +
        (props.description2 ? ` ${decode(props.description2)}.` : ""),
      category: "rfz",
      source: "cad",
    });
    boxes.set(id, bbox);
  }
  cache = { mtimeMs: stat.mtimeMs, zones };
  return { zones, boxes };
}

export const cadProvider: AirspaceProvider = {
  id: "cad",
  name: "Hong Kong (CAD eSUA)",
  async fetchZones(bounds: BBox): Promise<AirspaceZone[]> {
    const { zones, boxes: b } = loadSnapshot();
    return zones.filter((z) => {
      const zb = b.get(z.id);
      if (!zb) return false;
      return (
        zb.west < bounds.east &&
        zb.east > bounds.west &&
        zb.south < bounds.north &&
        zb.north > bounds.south
      );
    });
  },
};

/** Exposed for tests / diagnostics. */
export function reloadCadZones() {
  cache = null;
  boxes = new Map();
  loadSnapshot();
}
