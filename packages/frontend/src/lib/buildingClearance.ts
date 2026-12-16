/** Building clearance geometry — pure helpers, no React / network imports. */

export interface BuildingFeature {
  properties: {
    name?: string | null;
    kind?: string | null;
    topHeight?: number | null;
    baseHeight?: number | null;
    storeys?: number | null;
  };
  geometry: { type: "Polygon"; coordinates: number[][][] }; // rings of [lng, lat]
}

export interface ClearanceHit {
  waypointIndex: number;
  waypointAltitudeM: number;
  buildingTopM: number;
  buildingName: string;
  distanceM: number;
  inside: boolean;
}

const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LNG = 111320;

function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegmentM(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export interface ClearanceOptions {
  /** Horizontal radius (m) around the building to treat as a conflict. */
  radiusM?: number;
  /** Required vertical separation (m) above the building top. */
  marginM?: number;
}

/**
 * Check waypoints against building footprints.
 * `waypointAltitudesM` must be absolute (same datum as TopHeight — m above
 * HKPD / approx MSL), one per waypoint.
 */
export function checkBuildingClearance(
  waypoints: { index: number; latitude: number; longitude: number }[],
  altitudesM: (number | null)[],
  buildings: BuildingFeature[],
  opts: ClearanceOptions = {},
): ClearanceHit[] {
  const radius = opts.radiusM ?? 12;
  const margin = opts.marginM ?? 10;
  const hits: ClearanceHit[] = [];
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i];
    const alt = altitudesM[i];
    if (alt == null) continue;
    const cosLat = Math.cos((wp.latitude * Math.PI) / 180);
    let worst: ClearanceHit | null = null;
    for (const b of buildings) {
      const top = b.properties.topHeight;
      if (top == null || alt >= top + margin) continue;
      // Quick bbox reject from the outer ring
      const outer = b.geometry.coordinates[0];
      if (!outer) continue;
      let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
      for (const [lng, lat] of outer) {
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
      }
      const padLat = radius / M_PER_DEG_LAT + 1e-5;
      const padLng = radius / (M_PER_DEG_LNG * cosLat) + 1e-5;
      if (wp.latitude < minLat - padLat || wp.latitude > maxLat + padLat) continue;
      if (wp.longitude < minLng - padLng || wp.longitude > maxLng + padLng) continue;

      const inside = b.geometry.coordinates.some((ring) =>
        pointInRing(wp.longitude, wp.latitude, ring),
      );
      let distanceM = 0;
      if (!inside) {
        distanceM = Infinity;
        const px = (wp.longitude - wp.longitude) * M_PER_DEG_LNG * cosLat;
        const py = 0;
        for (const ring of b.geometry.coordinates) {
          for (let k = 0; k < ring.length - 1; k++) {
            const ax = (ring[k][0] - wp.longitude) * M_PER_DEG_LNG * cosLat;
            const ay = (ring[k][1] - wp.latitude) * M_PER_DEG_LAT;
            const bx = (ring[k + 1][0] - wp.longitude) * M_PER_DEG_LNG * cosLat;
            const by = (ring[k + 1][1] - wp.latitude) * M_PER_DEG_LAT;
            const d = distToSegmentM(px, py, ax, ay, bx, by);
            if (d < distanceM) distanceM = d;
          }
        }
        if (distanceM > radius) continue;
      }
      const hit: ClearanceHit = {
        waypointIndex: wp.index,
        waypointAltitudeM: alt,
        buildingTopM: top,
        buildingName: b.properties.name || b.properties.kind || "building",
        distanceM: inside ? 0 : distanceM,
        inside,
      };
      if (!worst || hit.buildingTopM > worst.buildingTopM) worst = hit;
    }
    if (worst) hits.push(worst);
  }
  return hits;
}
