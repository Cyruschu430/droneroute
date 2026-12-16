/**
 * Hong Kong mission-planning helpers:
 *  - verified camera sensor specs (never invent specs — unknown → custom)
 *  - deliverable presets (ortho / mesh / 3DGS / video) + grid plan math
 *  - 3DGS oblique ring generator
 *  - Litchi CSV export (16-column spec, 99-waypoint split)
 *  - Cap. 448G standard-operation compliance warnings
 */

import type { MissionConfig, Waypoint } from "@droneroute/shared";

// ── Sensors ──────────────────────────────────────────────

export interface SensorSpec {
  id: string;
  label: string;
  sensorWmm: number;
  sensorHmm: number;
  focalMm: number;
  pxW: number;
  pxH: number;
  /** Dual fixed-lens 360° drone camera (200° per lens, top + bottom). */
  dualLens360?: boolean;
  lensFovDeg?: number;
}

/** Verified main-camera specs (same table as OverlapGrid). */
export const SENSORS: SensorSpec[] = [
  {
    id: "mini-1-1.3-48",
    label: "1/1.3\" 48 MP (Mini 3/4 Pro, Air 3 wide)",
    sensorWmm: 9.66,
    sensorHmm: 7.27,
    focalMm: 6.72,
    pxW: 8064,
    pxH: 6048,
  },
  {
    id: "m3-4-3-20",
    label: "4/3\" 20 MP (Mavic 3 / 3E / 3T / 3M wide)",
    sensorWmm: 17.3,
    sensorHmm: 13.0,
    focalMm: 12.29,
    pxW: 5280,
    pxH: 3956,
  },
  {
    id: "air2s-1-20",
    label: "1\" 20 MP (Air 2S)",
    sensorWmm: 13.2,
    sensorHmm: 8.8,
    focalMm: 8.38,
    pxW: 5472,
    pxH: 3648,
  },
  {
    id: "p4-1-20",
    label: "1\" 20 MP (Phantom 4 / 4 Pro)",
    sensorWmm: 13.2,
    sensorHmm: 8.8,
    focalMm: 8.8,
    pxW: 5472,
    pxH: 3648,
  },
  {
    id: "m2pro-1-20",
    label: "1\" 20 MP (Mavic 2 Pro)",
    sensorWmm: 13.2,
    sensorHmm: 8.8,
    focalMm: 10.26,
    pxW: 5472,
    pxH: 3648,
  },
  {
    id: "mini5-1-50",
    label: "1\" 50 MP (Mini 5 Pro)",
    sensorWmm: 13.2,
    sensorHmm: 8.8,
    focalMm: 8.8,
    pxW: 8192,
    pxH: 6144,
  },
  // 360 drones: dual fixed lenses, ~200° each (one facing −90°, one +90°),
  // stitched to a full sphere. focalMm is an equidistant-fisheye estimate
  // f ≈ (sensor side / 2) / (FOV/2 in rad); px is per-lens 8K square.
  {
    id: "avata360-dual",
    label: "Dual 1/1.1\" 64 MP square · 200°/lens (Avata 360, est.)",
    sensorWmm: 9.3,
    sensorHmm: 9.3,
    focalMm: 2.66,
    pxW: 8192,
    pxH: 8192,
    dualLens360: true,
    lensFovDeg: 200,
  },
  {
    id: "antigravity1-dual",
    label: "Dual 1/1.28\" · 200°/lens (Antigravity A1, est.)",
    sensorWmm: 8.4,
    sensorHmm: 8.4,
    focalMm: 2.4,
    pxW: 8192,
    pxH: 8192,
    dualLens360: true,
    lensFovDeg: 200,
  },
  {
    id: "small-1-2.3-12",
    label: "1/2.3\" 12 MP (Mini 2, Mavic 2 Zoom, …)",
    sensorWmm: 6.17,
    sensorHmm: 4.55,
    focalMm: 4.5,
    pxW: 4000,
    pxH: 3000,
  },
];

/** Sensor table id → spec. */
export function sensorById(id: string | undefined): SensorSpec | null {
  if (!id) return null;
  return SENSORS.find((s) => s.id === id) ?? null;
}

/** Default sensor for a model (droneEnumValue / droneSubEnumValue). */
export function defaultSensorForDrone(
  droneEnumValue: number,
  droneSubEnumValue: number,
): SensorSpec | null {
  const mini = SENSORS[0]; // 1/1.3" 48 MP
  const m3 = SENSORS[1]; // 4/3" 20 MP
  const air2s = SENSORS[2];
  const p4 = SENSORS[3];
  const m2pro = SENSORS[4];
  const mini5 = SENSORS.find((s) => s.id === "mini5-1-50")!;
  const small = SENSORS.find((s) => s.id === "small-1-2.3-12")!;
  if (droneEnumValue === 100) {
    switch (droneSubEnumValue) {
      case 0:
      case 2:
      case 6: // Mini 4 Pro, Mini 3, Lito X1
        return mini;
      case 1:
      case 3:
      case 4: // Mini 2 SE, Mini 2, Mini 4K
        return small;
      case 5:
        return mini5;
      case 11: // Avata 360
        return SENSORS.find((s) => s.id === "avata360-dual")!;
      case 12: // Insta360 Antigravity A1
        return SENSORS.find((s) => s.id === "antigravity1-dual")!;
      default:
        return null;
    }
  }
  if (droneEnumValue === 77) {
    switch (droneSubEnumValue) {
      case 0:
      case 1:
      case 2:
      case 3:
      case 4: // M3E/3T/3M + consumer Mavic 3/3 Pro
        return m3;
      case 6: // Air 3
        return mini;
      case 8:
        return air2s;
      case 9:
        return m2pro;
      case 10:
        return small;
      case 11:
        return p4;
      default:
        return null;
    }
  }
  return null;
}


/** Maker-published wind resistance for the model list (m/s). */
export function droneMaxWindMs(droneEnumValue: number): number {
  switch (droneEnumValue) {
    case 100: // Mini 4 Pro — Level 5
      return 10.7;
    case 77: // Mavic 3E / 3T / 3M — 12 m/s
      return 12;
    case 67:
    case 68: // M30 / M30T — 15 m/s
      return 15;
    case 60:
    case 89: // M300 / M350 RTK — 12 m/s
      return 12;
    case 91: // Mavic 3D / 3TD
      return 12;
    default:
      return 10;
  }
}

// ── HK Cap. 448G standard-operation limits ───────────────

export interface HkCategory {
  id: "A1" | "A2";
  label: string;
  maxAglM: number;
  maxSpeedKmh: number;
}

export const HK_A1: HkCategory = {
  id: "A1",
  label: "Category A1 (≤ 250 g)",
  maxAglM: 30,
  maxSpeedKmh: 20,
};
export const HK_A2: HkCategory = {
  id: "A2",
  label: "Category A2 / exempted A1 (250 g – 7 kg)",
  maxAglM: 91,
  maxSpeedKmh: 50,
};

/**
 * Cap. 448G category from the model list.
 * Category A1 = ≤250 g: Mini line (sub 0–5) and Neo (8). Everything else —
 * Avata / Avata 2 / Avata 360 / Antigravity A1, Lito (weight unconfirmed),
 * Mavic 3 consumer and above — is treated as A2 (the safer, stricter limit).
 */
const A1_SUBS = new Set([0, 1, 2, 3, 4, 5, 8]);
export function hkCategoryForDrone(
  droneEnumValue: number,
  droneSubEnumValue = 0,
): HkCategory {
  return droneEnumValue === 100 && A1_SUBS.has(droneSubEnumValue)
    ? HK_A1
    : HK_A2;
}

// ── Deliverables ─────────────────────────────────────────

export type Deliverable = "ortho" | "mesh" | "3dgs" | "video" | "video3dgs-orbit" | "video3dgs-grid";

export interface DeliverablePreset {
  id: Deliverable;
  label: string;
  forTemplate: "grid" | "orbit";
  forwardOverlap: number;
  sideOverlap: number;
  gimbalPitch: number;
  speedMs: number;
  trigger: "distance" | "time";
  summary: string;
  notes: string[];
  /** photo = stills with trigger; video / video360 = continuous capture. */
  capture: "photo" | "video" | "video360";
  crosshatch?: boolean;
}

export const DELIVERABLES: DeliverablePreset[] = [
  {
    id: "ortho",
    label: "Orthophoto (2D map)",
    forTemplate: "grid",
    forwardOverlap: 0.75,
    sideOverlap: 0.65,
    gimbalPitch: -90,
    speedMs: 5,
    trigger: "distance",
    capture: "photo",
    summary: "Nadir grid at constant AGL; distance-triggered photos.",
    notes: ["70–80 % forward / 60–70 % side overlap", "Gimbal −90°, terrain follow if the site is sloped"],
  },
  {
    id: "mesh",
    label: "3D mesh / textured model",
    forTemplate: "grid",
    forwardOverlap: 0.75,
    sideOverlap: 0.7,
    gimbalPitch: -90,
    speedMs: 5,
    trigger: "distance",
    capture: "photo",
    crosshatch: true,
    summary: "Nadir grid + perpendicular crosshatch (or a 45° oblique pass on site).",
    notes: ["Crosshatch doubles coverage and vertical accuracy", "Enterprise models can fly Smart Oblique instead"],
  },
  {
    id: "3dgs",
    label: "3D Gaussian Splatting (360° video)",
    forTemplate: "orbit",
    forwardOverlap: 0.8,
    sideOverlap: 0.7,
    gimbalPitch: -35,
    speedMs: 2.8,
    trigger: "time",
    capture: "video360",
    summary: "Slow oblique rings around the subject (360 lens, 8K60 video).",
    notes: [
      "Lens mode 360°, 8K, 60 fps, shutter 1/1000–1/1600 s, ISO 100–400, fixed WB, no ND in typical light",
      "Flight speed 8–12 km/h (2.2–3.3 m/s) — waypoint speed is preset to 2.8 m/s",
      "COLMAP frame extraction: start at 2–3 fps (≈ 1.1–1.7 m between frames at 2.8 m/s)",
      "360 camera start/stop is manual — the route only controls where and how fast you fly",
    ],
  },
  {
    id: "video",
    label: "Video / photos (cinematic)",
    forTemplate: "orbit",
    forwardOverlap: 0,
    sideOverlap: 0,
    gimbalPitch: -30,
    speedMs: 5,
    trigger: "distance",
    capture: "video",
    summary: "Orbit around a POI with the camera aimed at the centre.",
    notes: ["Heading fixed toward POI (use the POI the template creates)"],
  },
  {
    id: "video3dgs-orbit",
    label: "3DGS from video (wide-angle orbit)",
    forTemplate: "orbit",
    forwardOverlap: 0.85,
    sideOverlap: 0.8,
    gimbalPitch: -30,
    speedMs: 2.8,
    trigger: "time",
    capture: "video",
    summary: "Continuous 4K/60 video on oblique rings; extract frames (2–3 fps) for COLMAP / 3DGS.",
    notes: [
      "Standard wide-angle camera, 30° downward gimbal, 2 rings (low 30 m / high 45 m)",
      "Speed 8–12 km/h (2.2–3.3 m/s) — slow enough to avoid rolling-shutter smear",
      "Extract 2–3 fps (frame spacing ≈ 0.9–1.4 m at 2.8 m/s); overlap along the ring is >90 %",
      "Keep the speed steady round the ring; pause at each waypoint if the gimbal re-aims",
    ],
  },
  {
    id: "video3dgs-grid",
    label: "3DGS from video (wide-angle grid)",
    forTemplate: "grid",
    forwardOverlap: 0.85,
    sideOverlap: 0.8,
    gimbalPitch: -60,
    speedMs: 2.8,
    trigger: "time",
    capture: "video",
    crosshatch: true,
    summary: "Slow crosshatch grid with continuous video (60 fps); extract frames for 3DGS.",
    notes: [
      "40–60 m oblique gimbal (−60°), crosshatch (two perpendicular passes)",
      "Speed 8–12 km/h (2.2–3.3 m/s); frame extraction 2–3 fps",
      "Side overlap depends on line spacing — keep lines ≤ footprint × (1 − side overlap)",
      "Video mode: no still-photo trigger; confirm the camera is recording between passes",
    ],
  },
];

export function deliverableFor(id: Deliverable): DeliverablePreset {
  return DELIVERABLES.find((d) => d.id === id) ?? DELIVERABLES[0];
}

// ── Grid plan math ───────────────────────────────────────

export interface GridPlan {
  altitudeM: number;
  gsdCmPx: number;
  footprintWM: number;
  footprintHM: number;
  alongSpacingM: number;
  lineSpacingM: number;
  speedMs: number;
  gimbalPitch: number;
  trigger: "distance" | "time";
  frameIntervalS: number;
}

export function planGrid(
  sensor: SensorSpec,
  altitudeM: number,
  preset: DeliverablePreset,
): GridPlan {
  const fpW = (sensor.sensorWmm / sensor.focalMm) * altitudeM;
  const fpH = (sensor.sensorHmm / sensor.focalMm) * altitudeM;
  const along = fpH * (1 - preset.forwardOverlap);
  const line = fpW * (1 - preset.sideOverlap);
  const gsdCmPx = ((sensor.sensorWmm / sensor.pxW) * ((altitudeM * 1000) / sensor.focalMm)) / 10;
  const frameIntervalS = preset.speedMs > 0 ? along / preset.speedMs : 0;
  return {
    altitudeM,
    gsdCmPx,
    footprintWM: fpW,
    footprintHM: fpH,
    alongSpacingM: along,
    lineSpacingM: line,
    speedMs: preset.speedMs,
    gimbalPitch: preset.gimbalPitch,
    trigger: preset.trigger,
    frameIntervalS,
  };
}

// ── 3DGS oblique rings ───────────────────────────────────

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

function destination(lat: number, lng: number, distM: number, bearingDeg: number): [number, number] {
  const d = distM / R;
  const b = rad(bearingDeg);
  const lat1 = rad(lat);
  const lng1 = rad(lng);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return [deg(lat2), deg(lng2)];
}

function bearingTo(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const φ1 = rad(lat1),
    φ2 = rad(lat2),
    Δλ = rad(lng2 - lng1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Multi-ring oblique orbit for 3DGS. Outer ring at `radiusM`, inner ring at
 * 0.6× radius and +6 m height so the splat has parallax from two distances.
 */
export function build3dgsOrbit(params: {
  center: [number, number];
  radiusM: number;
  altitudeM: number;
  pointsPerRing: number;
  gimbalPitch: number;
  speedMs: number;
  clockwise?: boolean;
}): { waypoints: Omit<Waypoint, "index" | "name">[]; pois: { name: string; latitude: number; longitude: number; height: number }[] } {
  const { center, radiusM, altitudeM, pointsPerRing, gimbalPitch, speedMs } = params;
  const clockwise = params.clockwise ?? true;
  const rings = [
    { radius: radiusM, alt: altitudeM },
    { radius: Math.max(5, radiusM * 0.6), alt: altitudeM + 6 },
  ];
  const waypoints: Omit<Waypoint, "index" | "name">[] = [];
  for (const ring of rings) {
    for (let i = 0; i < pointsPerRing; i++) {
      const frac = i / pointsPerRing;
      const ang = clockwise ? frac * 360 : 360 - frac * 360;
      const [lat, lng] = destination(center[0], center[1], ring.radius, ang);
      const brg = bearingTo(lat, lng, center[0], center[1]);
      const normalizedHeading = brg > 180 ? brg - 360 : brg;
      waypoints.push({
        latitude: lat,
        longitude: lng,
        height: ring.alt,
        speed: speedMs,
        useGlobalSpeed: false,
        useGlobalHeight: false,
        useGlobalHeadingParam: false,
        headingMode: "fixed",
        headingAngle: Math.round(normalizedHeading),
        useGlobalTurnParam: false,
        turnMode: "toPointAndPassWithContinuityCurvature",
        turnDampingDist: 0,
        gimbalPitchAngle: gimbalPitch,
        actions: [],
      });
    }
  }
  const pois = [{ name: "Capture subject", latitude: center[0], longitude: center[1], height: 0 }];
  return { waypoints, pois };
}

// ── Litchi CSV export ────────────────────────────────────

const LITCHI_HEADER =
  "latitude,longitude,altitude(m),heading(deg),curvesize(m),rotationdir,gimbalmode,gimbalpitchangle,altitudemode,speed(m/s),poi_latitude,poi_longitude,poi_altitude(m),poi_altitudemode,photo_timeinterval,photo_distinterval";

const M_PER_DEG_LAT = 110540;

function legDistanceM(waypoints: Waypoint[], i: number): number {
  const a = waypoints[i];
  const b = waypoints[i + 1];
  if (!b) return 0;
  const dLat = (b.latitude - a.latitude) * M_PER_DEG_LAT;
  const dLng = (b.longitude - a.longitude) * M_PER_DEG_LAT * Math.cos(rad(a.latitude));
  return Math.hypot(dLat, dLng);
}

export interface LitchiExport {
  files: { name: string; csv: string }[];
  timeIntervalS: number;
  distanceIntervalM: number;
  warnings: string[];
}

/**
 * 16-column Litchi CSV. `intervalM` is the planned along-track photo spacing
 * (from the grid plan). Trigger "distance" is what the Litchi app uses;
 * "time" is required for the DJI Fly path via Litchi Hub (min 2 s).
 */
export function buildLitchiCsv(
  waypoints: Waypoint[],
  config: MissionConfig,
  options: { trigger: "distance" | "time"; intervalM: number },
): LitchiExport {
  const warnings: string[] = [];
  if (waypoints.length === 0) return { files: [], timeIntervalS: 0, distanceIntervalM: 0, warnings };

  const speedFallback = config.autoFlightSpeed || 5;
  const minLegM = Math.min(...waypoints.map((_, i) => legDistanceM(waypoints, i)).filter((d) => d > 0.5));
  const intervalM = options.intervalM > 0 ? options.intervalM : Number.isFinite(minLegM) ? minLegM : 10;
  const avgSpeed = speedFallback;
  let timeIntervalS = intervalM / avgSpeed;
  if (options.trigger === "time" && timeIntervalS < 2) {
    timeIntervalS = 2;
    warnings.push(
      `Time trigger clamped to 2 s (DJI Fly minimum) — spacing becomes ${(2 * avgSpeed).toFixed(1)} m; slow down to keep ${intervalM.toFixed(1)} m`,
    );
  }
  const distInterval = options.trigger === "distance" ? intervalM : 0;
  const timeInterval = options.trigger === "time" ? timeIntervalS : 0;

  const rows: string[] = [LITCHI_HEADER];
  const perWaypoint = waypoints.map((wp, i) => {
    const ref = waypoints[i + 1] ?? waypoints[i - 1] ?? wp;
    let heading =
      wp.headingMode === "fixed" || wp.headingMode === "smoothTransition"
        ? (wp.headingAngle ?? 0)
        : bearingTo(wp.latitude, wp.longitude, ref.latitude, ref.longitude);
    if (heading > 180) heading -= 360;
    const speed = wp.useGlobalSpeed ? speedFallback : wp.speed;
    const alt = Number(wp.height.toFixed(2));
    return [
      wp.latitude.toFixed(7),
      wp.longitude.toFixed(7),
      alt,
      Math.round(heading),
      0,
      0,
      2,
      Math.round(wp.gimbalPitchAngle),
      0,
      Number(speed.toFixed(2)),
      0,
      0,
      0,
      0,
      Number(timeInterval.toFixed(2)),
      Number(distInterval.toFixed(2)),
    ].join(",");
  });
  rows.push(...perWaypoint);

  if (waypoints.length <= 99) {
    return {
      files: [{ name: "litchi.csv", csv: rows.join("\n") + "\n" }],
      timeIntervalS,
      distanceIntervalM: intervalM,
      warnings,
    };
  }
  const files: { name: string; csv: string }[] = [];
  for (let start = 0, part = 1; start < waypoints.length; start += 99, part++) {
    const chunk = rows.slice(1 + start, 1 + start + 99);
    files.push({
      name: `litchi_part${part}.csv`,
      csv: [LITCHI_HEADER, ...chunk].join("\n") + "\n",
    });
  }
  warnings.push(`Split into ${files.length} CSV files (Litchi 99-waypoint limit)`);
  return { files, timeIntervalS, distanceIntervalM: intervalM, warnings };
}

// ── Cap. 448G compliance warnings ────────────────────────

export interface HkFinding {
  id: string;
  severity: "warning" | "info";
  label: string;
  detail: string;
}

export function hkComplianceFindings(
  waypoints: Waypoint[],
  config: MissionConfig,
): HkFinding[] {
  const out: HkFinding[] = [];
  if (waypoints.length === 0) return out;
  const cat = hkCategoryForDrone(config.droneEnumValue, config.droneSubEnumValue);

  if (config.heightMode !== "EGM96") {
    const maxH = Math.max(...waypoints.map((w) => w.height));
    if (maxH > cat.maxAglM) {
      out.push({
        id: "hk-alt",
        severity: "warning",
        label: "HK altitude limit",
        detail: `Highest waypoint is ${maxH.toFixed(0)} m AGL — ${cat.label} standard operations cap at ${cat.maxAglM} m (${Math.round(cat.maxAglM * 3.2808)} ft). Higher needs CAD permission (Advanced Operation).`,
      });
    }
  }

  const maxKmh = Math.max(
    ...waypoints.map((w) => (w.useGlobalSpeed ? config.autoFlightSpeed : w.speed) * 3.6),
  );
  if (maxKmh > cat.maxSpeedKmh) {
    out.push({
      id: "hk-speed",
      severity: "warning",
      label: "HK speed limit",
      detail: `Fastest leg is ${maxKmh.toFixed(0)} km/h — ${cat.label} standard operations cap at ${cat.maxSpeedKmh} km/h.`,
    });
  }
  return out;
}



// ── Overlap check (from actual mission geometry) ─────────

export interface OverlapResult {
  altitudeM: number;
  gsdCmPx: number;
  footprintWM: number;
  footprintHM: number;
  alongSpacingM: number;
  lineSpacingM: number | null;
  forwardOverlap: number | null;
  sideOverlap: number | null;
  headingDeg: number | null;
  lines: number;
  notes: string[];
}

const M_PER_DEG_LNG_EQ = 111320;

/**
 * Estimate the spacing between parallel flight lines from the waypoints.
 * Takes segments whose bearing is within 12° of the dominant (length-weighted)
 * heading, projects their midpoints onto the perpendicular axis and returns
 * the median gap between distinct lines.
 */
export function estimateLineSpacing(waypoints: { latitude: number; longitude: number }[]): {
  spacingM: number;
  headingDeg: number;
  lines: number;
} | null {
  if (waypoints.length < 3) return null;
  const lat0 = waypoints[0].latitude;
  const toXY = (lat: number, lng: number): [number, number] => [
    (lng - waypoints[0].longitude) * M_PER_DEG_LNG_EQ * Math.cos(rad(lat0)),
    (lat - lat0) * M_PER_DEG_LAT,
  ];
  type Seg = { heading: number; len: number; mx: number; my: number };
  const segs: Seg[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [ax, ay] = toXY(waypoints[i].latitude, waypoints[i].longitude);
    const [bx, by] = toXY(waypoints[i + 1].latitude, waypoints[i + 1].longitude);
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    let h = (deg(Math.atan2(dx, dy)) + 360) % 360; // bearing, 0 = north
    if (h >= 180) h -= 180; // undirected line orientation
    segs.push({ heading: h, len, mx: (ax + bx) / 2, my: (ay + by) / 2 });
  }
  if (segs.length === 0) return null;
  // Dominant heading = highest total length in 10° bins (undirected).
  const bins = new Map<number, number>();
  for (const seg of segs) {
    const b = Math.round(seg.heading / 10) * 10;
    bins.set(b, (bins.get(b) ?? 0) + seg.len);
  }
  let domBin = 0;
  let domLen = -1;
  for (const [b, l] of bins) {
    if (l > domLen) {
      domLen = l;
      domBin = b;
    }
  }
  const domSegs = segs.filter((s) => {
    const d = Math.abs(((s.heading - domBin + 90 + 180) % 180) - 90);
    return d <= 12;
  });
  if (domSegs.length < 2) return null;
  const headingRad = rad(domBin);
  // Unit normal (perpendicular) to the dominant heading.
  const nx = Math.cos(headingRad);
  const ny = -Math.sin(headingRad);
  const offsets = domSegs
    .map((s) => s.mx * nx + s.my * ny)
    .sort((a, b) => a - b);
  // Cluster offsets closer than 2 m into line centres.
  const centres: number[] = [];
  let sum = offsets[0];
  let n = 1;
  for (let i = 1; i < offsets.length; i++) {
    if (offsets[i] - offsets[i - 1] <= 2) {
      sum += offsets[i];
      n++;
    } else {
      centres.push(sum / n);
      sum = offsets[i];
      n = 1;
    }
  }
  centres.push(sum / n);
  if (centres.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < centres.length; i++) gaps.push(centres[i] - centres[i - 1]);
  gaps.sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  const spacingM = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
  return { spacingM, headingDeg: domBin, lines: centres.length };
}

/** Achieved overlaps for the current mission (interval from the plan). */
export function computeOverlap(
  waypoints: { latitude: number; longitude: number; height: number }[],
  sensor: SensorSpec,
  intervalM: number,
): OverlapResult | null {
  if (waypoints.length < 2) return null;
  const heights = waypoints.map((w) => w.height).sort((a, b) => a - b);
  const altitudeM = heights[Math.floor(heights.length / 2)];
  if (!(altitudeM > 0)) return null;
  const fpW = (sensor.sensorWmm / sensor.focalMm) * altitudeM;
  const fpH = (sensor.sensorHmm / sensor.focalMm) * altitudeM;
  const gsdCmPx =
    (sensor.sensorWmm / sensor.pxW) * ((altitudeM * 1000) / sensor.focalMm) / 10;
  const lines = estimateLineSpacing(waypoints);
  const notes: string[] = [];
  const alongSpacingM = intervalM > 0 ? intervalM : fpH * 0.25;
  if (!(intervalM > 0)) notes.push("No photo interval saved — using a 75 % forward overlap assumption.");
  const forwardOverlap = Math.max(-1, Math.min(1, 1 - alongSpacingM / fpH));
  const sideOverlap =
    lines != null ? Math.max(-1, Math.min(1, 1 - lines.spacingM / fpW)) : null;
  if (lines == null) notes.push("Could not detect parallel flight lines for a side-overlap estimate (need a grid mission).");
  if (forwardOverlap < 0.6) notes.push("Forward overlap below 60 % — expect gaps in the ortho/point cloud.");
  if (sideOverlap != null && sideOverlap < 0.5) notes.push("Side overlap below 50 % — add flight lines.");
  return {
    altitudeM,
    gsdCmPx,
    footprintWM: fpW,
    footprintHM: fpH,
    alongSpacingM,
    lineSpacingM: lines?.spacingM ?? null,
    forwardOverlap,
    sideOverlap,
    headingDeg: lines?.headingDeg ?? null,
    lines: lines?.lines ?? 0,
    notes,
  };
}


// ── Video-to-3DGS overlap (continuous capture) ───────────

export interface VideoOverlapResult {
  frameSpacingM: number;
  footprintAlongM: number;
  footprintAcrossM: number;
  forwardOverlap: number | null;
  sideOverlap: number | null;
  /** Speed ceiling (m/s) that still meets the target overlap at this fps. */
  maxSpeedMs: number | null;
  /** Extraction fps needed to meet the target overlap at the chosen speed. */
  neededExtractFps: number | null;
  notes: string[];
}

/**
 * Overlap for video-based 3DGS. Continuous capture has no photo interval:
 * the effective along-track spacing is speed / extractFps (the fps at which
 * frames are pulled for COLMAP / 3DGS training).
 *
 * Standard wide-angle lens: footprint from sensor geometry at the altitude.
 * 360° lens: nadir hemisphere → ground footprint diameter ≈ 2 × altitude.
 */
export function computeVideoOverlap(args: {
  sensor: SensorSpec;
  altitudeM: number;
  speedMs: number;
  extractFps: number;
  lineSpacingM?: number | null;
  capture: "video" | "video360";
  targetOverlap?: number;
}): VideoOverlapResult | null {
  const { sensor, altitudeM, speedMs, extractFps, lineSpacingM, capture } = args;
  if (!(altitudeM > 0) || !(speedMs > 0) || !(extractFps > 0)) return null;
  const target = args.targetOverlap ?? 0.8;
  const fpAcross = capture === "video360" ? altitudeM * 2 : (sensor.sensorWmm / sensor.focalMm) * altitudeM;
  const fpAlong = capture === "video360" ? altitudeM * 2 : (sensor.sensorHmm / sensor.focalMm) * altitudeM;
  const frameSpacingM = speedMs / extractFps;
  const forwardOverlap = Math.max(-1, Math.min(1, 1 - frameSpacingM / fpAlong));
  const sideOverlap =
    lineSpacingM != null && lineSpacingM > 0
      ? Math.max(-1, Math.min(1, 1 - lineSpacingM / fpAcross))
      : null;
  const maxSpeedMs = (1 - target) * fpAlong * extractFps;
  const neededExtractFps = speedMs / ((1 - target) * fpAlong);
  const notes: string[] = [];
  if (capture === "video360") {
    notes.push("360° lens: nadir footprint ≈ 2 × altitude; overlap is rarely the limit — watch motion blur, exposure lock and stitching seams.");
  } else {
    notes.push("Standard lens: extract 2–3 fps from 60 fps footage for COLMAP / 3DGS; keep speed steady (8–12 km/h).");
  }
  if (forwardOverlap < target) {
    notes.push(
      `Forward overlap ${Math.round(forwardOverlap * 100)}% < target ${Math.round(target * 100)}% — raise extraction to ${neededExtractFps.toFixed(1)} fps or slow to ${maxSpeedMs.toFixed(1)} m/s.`,
    );
  }
  if (sideOverlap != null && sideOverlap < 0.6) {
    notes.push("Side overlap below 60% — tighten line spacing (more flight lines).");
  }
  if (capture === "video360" && sideOverlap == null) {
    notes.push("Fly a closed ring / crosshatch so every side of the subject is seen from at least two directions.");
  }
  return {
    frameSpacingM,
    footprintAlongM: fpAlong,
    footprintAcrossM: fpAcross,
    forwardOverlap,
    sideOverlap,
    maxSpeedMs,
    neededExtractFps,
    notes,
  };
}

// ── HK DTM terrain-follow baking ─────────────────────────

/**
 * Bake DTM terrain follow into waypoint heights. Each waypoint's current
 * height is treated as its target AGL; the result is altitude relative to the
 * take-off point (Litchi altitudemode 0 / relativeToStartPoint):
 *   height = DEM(wp) + AGL − DEM(takeoff)
 * Returns null when the raster has no coverage for any waypoint.
 */
export function bakeTerrainFollow<
  T extends { latitude: number; longitude: number; height: number; useGlobalHeight?: boolean },
>(waypoints: T[], elevations: (number | null)[]): T[] | null {
  const ref = elevations.find((v) => v != null);
  if (ref == null) return null;
  return waypoints.map((wp, i) => {
    const g = elevations[i];
    if (g == null) return wp;
    const agl = wp.height;
    return {
      ...wp,
      height: Math.max(5, Math.round((g + agl - ref) * 10) / 10),
      useGlobalHeight: false,
    };
  });
}

// ── Mission brief ────────────────────────────────────────

export function buildMissionBrief(args: {
  missionName: string;
  waypoints: Waypoint[];
  config: MissionConfig;
  findings: HkFinding[];
  envSummary?: string;
  planNotes?: string[];
}): string {
  const ws = args.waypoints;
  const config = args.config;
  const totalM = ws.reduce((s, _, i) => s + legDistanceM(ws, i), 0);
  const maxH = ws.length ? Math.max(...ws.map((w) => w.height)) : 0;
  const speed = config.autoFlightSpeed;
  const minutes = speed > 0 ? totalM / speed / 60 : 0;
  const lines = [
    `# Mission brief — ${args.missionName || "Untitled"}`,
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## Route",
    `- Waypoints: ${ws.length}`,
    `- Path length: ${totalM >= 1000 ? (totalM / 1000).toFixed(2) + " km" : totalM.toFixed(0) + " m"}`,
    `- Cruise speed: ${speed} m/s (${(speed * 3.6).toFixed(0)} km/h)`,
    `- Max height: ${maxH.toFixed(0)} m (${config.heightMode})`,
    `- Estimated flight time: ${minutes.toFixed(1)} min (excl. climb/RTH)`,
    "",
    "## HK compliance (Cap. 448G)",
    ...(args.findings.length
      ? args.findings.map((f) => `- **${f.label}**: ${f.detail}`)
      : ["- No altitude/speed findings for standard operations."]),
    "- Daylight only, VLOS; check the eSUA Drone Map and AIP SUP for temporary RFZ before flying.",
    "",
  ];
  if (args.planNotes?.length) {
    lines.push("## Capture plan", ...args.planNotes.map((n) => `- ${n}`), "");
  }
  if (args.envSummary) {
    lines.push("## Environment", args.envSummary, "");
  }
  return lines.join("\n");
}
