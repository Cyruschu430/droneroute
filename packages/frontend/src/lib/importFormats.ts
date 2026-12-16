/**
 * Import mission/route files: our mission JSON, GeoJSON (as exported by
 * buildMissionGeoJson) and KML (LineString + Points + Polygons).
 * Parsing only — no network, no React.
 */

interface ImportedWp {
  index: number;
  name: string;
  latitude: number;
  longitude: number;
  height: number;
  speed: number;
  useGlobalSpeed: boolean;
  useGlobalHeight: boolean;
  useGlobalHeadingParam: boolean;
  useGlobalTurnParam: boolean;
  gimbalPitchAngle: number;
  actions: unknown[];
}
interface ImportedPoi {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  height: number;
  icon?: string;
}
interface ImportedObstacle {
  id: string;
  name: string;
  description: string;
  vertices: [number, number][];
}

export interface ImportResult {
  name: string;
  config?: Record<string, unknown>;
  waypoints: ImportedWp[];
  pois: ImportedPoi[];
  obstacles: ImportedObstacle[];
}

const uid = () => Math.random().toString(36).slice(2, 10);

function wpFrom(lat: number, lng: number, height = 30): ImportedWp {
  return {
    index: 0,
    name: "",
    latitude: lat,
    longitude: lng,
    height: Number.isFinite(height) ? height : 30,
    speed: 5,
    useGlobalSpeed: true,
    useGlobalHeight: false,
    useGlobalHeadingParam: true,
    useGlobalTurnParam: true,
    gimbalPitchAngle: -90,
    actions: [],
  };
}

function normalizeWaypoints(list: Partial<ImportedWp>[]): ImportedWp[] {
  return list.map((w, i) => ({
    ...wpFrom(Number(w.latitude), Number(w.longitude), Number(w.height ?? 30)),
    ...w,
    index: i,
    name: w.name || `WP${i + 1}`,
    actions: Array.isArray(w.actions) ? w.actions : [],
  }));
}

function fromJsonDoc(obj: Record<string, unknown>, fallbackName: string): ImportResult | null {
  if (!Array.isArray(obj.waypoints)) return null;
  return {
    name: typeof obj.name === "string" && obj.name ? obj.name : fallbackName,
    config: (obj.config as Record<string, unknown>) || undefined,
    waypoints: normalizeWaypoints(obj.waypoints as Partial<ImportedWp>[]),
    pois: Array.isArray(obj.pois)
      ? (obj.pois as ImportedPoi[]).map((p) => ({
          ...p,
          id: p.id || uid(),
          height: p.height ?? 20,
        }))
      : [],
    obstacles: Array.isArray(obj.obstacles) ? (obj.obstacles as ImportedObstacle[]) : [],
  };
}

function fromGeoJson(obj: Record<string, unknown>, fallbackName: string): ImportResult | null {
  if (obj.type !== "FeatureCollection" || !Array.isArray(obj.features)) return null;
  const wps: Partial<ImportedWp>[] = [];
  const pois: ImportedPoi[] = [];
  const obstacles: ImportedObstacle[] = [];
  let lineWaypoints: Partial<ImportedWp>[] = [];
  for (const f of obj.features as {
    properties?: Record<string, unknown>;
    geometry?: { type?: string; coordinates?: unknown };
  }[]) {
    const props = f.properties ?? {};
    const g = f.geometry;
    if (!g) continue;
    if (g.type === "LineString" && Array.isArray(g.coordinates)) {
      lineWaypoints = (g.coordinates as number[][]).map((c) =>
        wpFrom(c[1], c[0], c[2] ?? 30),
      );
    } else if (g.type === "Point" && Array.isArray(g.coordinates)) {
      const c = g.coordinates as number[];
      const kind = String(props.kind ?? "");
      if (kind === "poi") {
        pois.push({
          id: String(props.id ?? uid()),
          name: String(props.name ?? `POI ${pois.length + 1}`),
          latitude: c[1],
          longitude: c[0],
          height: Number(props.height ?? c[2] ?? 20),
          icon: typeof props.icon === "string" ? props.icon : undefined,
        });
      } else {
        wps.push({
          ...wpFrom(c[1], c[0], c[2] ?? props.height ?? 30),
          name: props.name ? String(props.name) : undefined,
          gimbalPitchAngle: props.gimbalPitchAngle != null ? Number(props.gimbalPitchAngle) : -90,
        });
      }
    } else if (g.type === "Polygon" && Array.isArray(g.coordinates)) {
      const ring = (g.coordinates as number[][][])[0];
      if (ring && ring.length >= 3) {
        const verts = ring.slice(0, ring.length - 1).map(
          (c) => [c[1], c[0]] as [number, number],
        );
        obstacles.push({
          id: uid(),
          name: String(props.name ?? `Obstacle ${obstacles.length + 1}`),
          description: String(props.description ?? ""),
          vertices: verts,
        });
      }
    }
  }
  const chosen = wps.length >= 2 ? wps : lineWaypoints;
  if (chosen.length === 0) return null;
  return {
    name: fallbackName,
    waypoints: normalizeWaypoints(chosen),
    pois,
    obstacles,
  };
}

function fromKml(text: string, fallbackName: string): ImportResult | null {
  const wps: Partial<ImportedWp>[] = [];
  const pois: ImportedPoi[] = [];
  const obstacles: ImportedObstacle[] = [];
  const blocks = text.match(/<Placemark[\s\S]*?<\/Placemark>/g) ?? [];
  for (const b of blocks) {
    const name = /<name>([^<]*)<\/name>/.exec(b)?.[1] ?? "";
    const line = /<LineString[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/.exec(b);
    if (line) {
      const coords = line[1].trim().split(/\s+/).map((c) => c.split(",").map(Number));
      for (const c of coords) {
        if (Number.isFinite(c[0]) && Number.isFinite(c[1]))
          wps.push(wpFrom(c[1], c[0], c[2] ?? 30));
      }
      continue;
    }
    const pt = /<Point>([\s\S]*?)<\/Point>/.exec(b);
    if (pt) {
      const coords = /<coordinates>([\s\S]*?)<\/coordinates>/.exec(pt[1])?.[1]?.trim().split(",").map(Number);
      if (coords && Number.isFinite(coords[0])) {
        if (/^poi\b/i.test(name) || /<styleUrl>#poi<\/styleUrl>/.test(b)) {
          pois.push({ id: uid(), name, latitude: coords[1], longitude: coords[0], height: coords[2] ?? 20 });
        } else {
          wps.push({ ...wpFrom(coords[1], coords[0], coords[2] ?? 30), name });
        }
      }
      continue;
    }
    const poly = /<Polygon[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/.exec(b);
    if (poly) {
      const coords = poly[1].trim().split(/\s+/).map((c) => c.split(",").map(Number));
      if (coords.length >= 4) {
        const verts = coords.slice(0, coords.length - 1).map((c) => [c[1], c[0]] as [number, number]);
        const desc = /<description>([^<]*)<\/description>/.exec(b)?.[1] ?? "";
        obstacles.push({ id: uid(), name: name || `Obstacle ${obstacles.length + 1}`, description: desc, vertices: verts });
      }
    }
  }
  if (wps.length === 0) return null;
  return { name: fallbackName, waypoints: normalizeWaypoints(wps), pois, obstacles };
}

/** Dispatch by content: mission JSON, GeoJSON or KML. */
export function importMissionText(text: string, fallbackName: string): ImportResult | null {
  const t = text.trim();
  if (t.startsWith("{")) {
    try {
      const obj = JSON.parse(t) as Record<string, unknown>;
      if (obj.type === "FeatureCollection") return fromGeoJson(obj, fallbackName);
      return fromJsonDoc(obj, fallbackName);
    } catch {
      return null;
    }
  }
  if (/<kml[\s>]/i.test(t)) return fromKml(t, fallbackName);
  return null;
}
