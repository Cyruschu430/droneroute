/**
 * Mission export formats: KML, GeoJSON, JSON, CSV.
 * (KMZ is generated server-side as a DJI WPML wayline via /api/kmz/generate.)
 */

interface Wp {
  index: number;
  name?: string;
  latitude: number;
  longitude: number;
  height: number;
  speed?: number;
  gimbalPitchAngle?: number;
  actions?: { actionType?: string }[];
}
interface Poi {
  id?: string;
  name?: string;
  latitude: number;
  longitude: number;
  height?: number;
  icon?: string;
}
interface Obstacle {
  id?: string;
  name?: string;
  description?: string;
  vertices: [number, number][];
}


function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** KML with flight path LineString + waypoint / POI / obstacle placemarks. */
export function buildKml(
  name: string,
  waypoints: Wp[],
  pois: Poi[] = [],
  obstacles: Obstacle[] = [],
): string {
  const coords = waypoints
    .map((w) => `${w.longitude.toFixed(6)},${w.latitude.toFixed(6)},${w.height}`)
    .join(" ");
  const parts: string[] = [];
  parts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  parts.push(`<kml xmlns="http://www.opengis.net/kml/2.2"><Document>`);
  parts.push(`<name>${esc(name)}</name>`);
  parts.push(`<Style id="wp"><IconStyle><color>ffE6B400</color><scale>0.8</scale></IconStyle></Style>`);
  parts.push(`<Style id="poi"><IconStyle><color>ff2A2AE6</color><scale>0.9</scale></IconStyle></Style>`);
  parts.push(`<Style id="obs"><LineStyle><color>ff2A2AEF</color><width>2</width></LineStyle><PolyStyle><color>40EF4444</color></PolyStyle></Style>`);
  if (waypoints.length >= 2) {
    parts.push(
      `<Placemark><name>Flight path</name><styleUrl>#path</styleUrl>` +
        `<LineString><tessellate>1</tessellate><altitudeMode>absolute</altitudeMode><coordinates>${coords}</coordinates></LineString></Placemark>`,
    );
  }
  for (const w of waypoints) {
    parts.push(
      `<Placemark><name>${w.index + 1}${w.name ? " — " + esc(w.name) : ""}</name>` +
        `<description>Height ${w.height} m</description><styleUrl>#wp</styleUrl>` +
        `<Point><altitudeMode>absolute</altitudeMode><coordinates>${w.longitude.toFixed(6)},${w.latitude.toFixed(6)},${w.height}</coordinates></Point></Placemark>`,
    );
  }
  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    parts.push(
      `<Placemark><name>${esc(p.name || `POI ${i + 1}`)}</name><styleUrl>#poi</styleUrl>` +
        `<Point><altitudeMode>absolute</altitudeMode><coordinates>${p.longitude.toFixed(6)},${p.latitude.toFixed(6)},${p.height ?? 20}</coordinates></Point></Placemark>`,
    );
  }
  for (const o of obstacles) {
    if (o.vertices.length < 3) continue;
    const ring = [...o.vertices, o.vertices[0]]
      .map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)},0`)
      .join(" ");
    parts.push(
      `<Placemark><name>${esc(o.name || "Obstacle")}</name>` +
        `<description>${esc(o.description || "")}</description><styleUrl>#obs</styleUrl>` +
        `<Polygon><tessellate>1</tessellate><outerBoundaryIs><LinearRing><coordinates>${ring}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`,
    );
  }
  parts.push(`</Document></kml>`);
  return parts.join("\n");
}

/** GeoJSON FeatureCollection: flight path, waypoints, POIs, obstacles. */
export function buildMissionGeoJson(
  waypoints: Wp[],
  pois: Poi[] = [],
  obstacles: Obstacle[] = [],
): unknown {
  const features: unknown[] = [];
  if (waypoints.length >= 2) {
    features.push({
      type: "Feature",
      properties: { kind: "flightpath", count: waypoints.length },
      geometry: {
        type: "LineString",
        coordinates: waypoints.map((w) => [w.longitude, w.latitude, w.height]),
      },
    });
  }
  for (const w of waypoints) {
    features.push({
      type: "Feature",
      properties: {
        kind: "waypoint",
        index: w.index,
        name: w.name ?? null,
        height: w.height,
        speed: w.speed ?? null,
        gimbalPitchAngle: w.gimbalPitchAngle ?? null,
        takePhoto: !!w.actions?.some((a) => a.actionType === "takePhoto"),
      },
      geometry: {
        type: "Point",
        coordinates: [w.longitude, w.latitude, w.height],
      },
    });
  }
  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    features.push({
      type: "Feature",
      properties: {
        kind: "poi",
        name: p.name || `POI ${i + 1}`,
        height: p.height ?? null,
        icon: p.icon?.startsWith("data:") ? "custom" : p.icon ?? null,
      },
      geometry: {
        type: "Point",
        coordinates: [p.longitude, p.latitude, p.height ?? 0],
      },
    });
  }
  for (const o of obstacles) {
    if (o.vertices.length < 3) continue;
    features.push({
      type: "Feature",
      properties: {
        kind: "obstacle",
        name: o.name ?? null,
        description: o.description ?? null,
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [...o.vertices.map(([lat, lng]) => [lng, lat]), [o.vertices[0][1], o.vertices[0][0]]],
        ],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

/** Full mission document (same shape the save API accepts). */
export function buildMissionJson(payload: {
  name: string;
  config: object;
  waypoints: Wp[];
  pois?: Poi[];
  obstacles?: Obstacle[];
}): string {
  return JSON.stringify(
    {
      name: payload.name,
      config: payload.config,
      waypoints: payload.waypoints,
      pois: payload.pois ?? [],
      obstacles: payload.obstacles ?? [],
    },
    null,
    2,
  );
}

function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Waypoint table CSV (one row per waypoint). */
export function buildWaypointsCsv(waypoints: Wp[]): string {
  const header = [
    "index",
    "name",
    "latitude",
    "longitude",
    "height_m",
    "speed_ms",
    "gimbal_pitch_deg",
    "take_photo",
  ];
  const rows = waypoints.map((w) =>
    [
      w.index,
      w.name ?? `WP${w.index + 1}`,
      w.latitude.toFixed(7),
      w.longitude.toFixed(7),
      w.height,
      w.speed ?? "",
      w.gimbalPitchAngle ?? "",
      w.actions?.some((a) => a.actionType === "takePhoto") ? 1 : 0,
    ]
      .map(csvCell)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n") + "\n";
}
