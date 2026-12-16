/**
 * Self-check for the HK planner math (run: npx tsx src/lib/hkPlanner.check.ts).
 * Pure asserts, no test framework.
 */
import {
  SENSORS,
  deliverableFor,
  planGrid,
  buildLitchiCsv,
  hkComplianceFindings,
  build3dgsOrbit,
  hkCategoryForDrone,
  droneMaxWindMs,
  bakeTerrainFollow,
  computeOverlap,
  estimateLineSpacing,
  computeVideoOverlap,
} from "./hkPlanner";
import { textToPdf } from "./pdf";
import { generateCorridor } from "./templates";
import { defaultSensorForDrone, DELIVERABLES } from "./hkPlanner";
import { checkBuildingClearance } from "./buildingClearance";
import { buildKml, buildMissionGeoJson, buildMissionJson, buildWaypointsCsv, buildGenericKmz } from "./exportFormats";
import { importMissionText } from "./importFormats";
import type { MissionConfig, Waypoint } from "@droneroute/shared";

const m3 = SENSORS[1]; // 4/3" 20 MP
const ortho = deliverableFor("ortho");
const p = planGrid(m3, 80, ortho);

// GSD = (17.3 mm / 5280 px) * (80000 mm / 12.29 mm) = 21.32 mm/px = 2.13 cm/px
if (Math.abs(p.gsdCmPx - 2.132) > 0.02) throw new Error(`GSD wrong: ${p.gsdCmPx}`);
// footprint W = 17.3/12.29*80 = 112.6 m ; line spacing = fpW*(1-0.65)
if (Math.abs(p.footprintWM - 112.6) > 0.5) throw new Error(`footprint wrong: ${p.footprintWM}`);
if (Math.abs(p.lineSpacingM - 112.6 * 0.35) > 0.5) throw new Error(`line spacing wrong: ${p.lineSpacingM}`);
if (Math.abs(p.alongSpacingM - (13.0 / 12.29) * 80 * 0.25) > 0.3) throw new Error(`along wrong: ${p.alongSpacingM}`);

// 3DGS preset speed 2.8 m/s (8-12 km/h band)
const d3 = deliverableFor("3dgs");
if (d3.speedMs < 2.2 || d3.speedMs > 3.3) throw new Error(`3dgs speed out of band: ${d3.speedMs}`);

// 3DGS rings
const rings = build3dgsOrbit({
  center: [22.3, 114.1],
  radiusM: 40,
  altitudeM: 30,
  pointsPerRing: 8,
  gimbalPitch: -35,
  speedMs: 2.8,
});
if (rings.waypoints.length !== 16) throw new Error(`rings wrong: ${rings.waypoints.length}`);
if (!rings.waypoints.every((w) => w.gimbalPitchAngle === -35 && w.speed === 2.8))
  throw new Error("ring waypoint params wrong");

// HK categories
if (hkCategoryForDrone(100, 0).id !== "A1") throw new Error("Mini 4 Pro should be A1");
if (hkCategoryForDrone(100, 11).id !== "A2" || hkCategoryForDrone(100, 9).id !== "A2") throw new Error("Avata / Avata 360 should be A2");
if (hkCategoryForDrone(100, 8).id !== "A1") throw new Error("Neo should be A1");
if (hkCategoryForDrone(77).maxAglM !== 91) throw new Error("Mavic 3E should be A2 (91 m)");
if (droneMaxWindMs(100) !== 10.7) throw new Error("wind rating wrong");

// Compliance findings
const config: MissionConfig = {
  droneEnumValue: 100,
  droneSubEnumValue: 0,
  payloadEnumValue: 66,
  flyToWaylineMode: "safely",
  finishAction: "goHome",
  exitOnRCLost: "executeLostAction",
  executeRCLostAction: "goBack",
  takeOffSecurityHeight: 20,
  globalTransitionalSpeed: 10,
  autoFlightSpeed: 7,
  maxBatteryMinutes: 25,
  heightMode: "aboveGroundLevel",
  globalHeadingMode: "followWayline",
  globalTurnMode: "toPointAndStopWithDiscontinuityCurvature",
  gimbalPitchMode: "usePointSetting",
};
const wps: Waypoint[] = [0, 1].map((i) => ({
  index: i,
  name: `WP ${i + 1}`,
  latitude: 22.3 + i * 0.001,
  longitude: 114.1,
  height: 50,
  speed: 7,
  useGlobalSpeed: true,
  useGlobalHeight: false,
  useGlobalHeadingParam: true,
  useGlobalTurnParam: true,
  gimbalPitchAngle: -90,
  actions: [],
}));
const findings = hkComplianceFindings(wps, config);
if (!findings.find((f) => f.id === "hk-alt")) throw new Error("expected altitude finding for A1 at 50 m");
if (!findings.find((f) => f.id === "hk-speed")) throw new Error("expected speed finding for A1 at 25 km/h");

// Litchi CSV
const csv = buildLitchiCsv(wps, config, { trigger: "distance", intervalM: 12 });
if (csv.files.length !== 1) throw new Error("expected single CSV");
const lines = csv.files[0].csv.trim().split("\n");
const EXPECTED_HEADER =
  "latitude,longitude,altitude(m),heading(deg),curvesize(m),rotationdir,gimbalmode,gimbalpitchangle,altitudemode,speed(m/s),poi_latitude,poi_longitude,poi_altitude(m),poi_altitudemode,photo_timeinterval,photo_distinterval";
if (lines[0] !== EXPECTED_HEADER) throw new Error("litchi header mismatch");
if (lines.length !== 3) throw new Error(`row count wrong: ${lines.length}`);
if (!lines[1].includes(",2,-90,0,7,")) throw new Error(`gimbal/speed columns wrong: ${lines[1]}`);
if (!/,0,12(\.0+)?$/.test(lines[1])) throw new Error(`distance interval wrong: ${lines[1]}`);

// 99-waypoint split + time trigger clamps to 2 s
const many: Waypoint[] = Array.from({ length: 120 }, (_, i) => ({ ...wps[0], index: i, latitude: 22.3 + i * 0.0001 }));
const split = buildLitchiCsv(many, config, { trigger: "time", intervalM: 5 });
if (split.files.length !== 2) throw new Error(`expected 2 parts, got ${split.files.length}`);
if (split.timeIntervalS !== 2) throw new Error(`expected 2 s clamp, got ${split.timeIntervalS}`);
if (split.files[0].csv.trim().split("\n").length !== 100) throw new Error("part 1 should have 99 rows");

// Terrain-follow baking: wps AGL 50 at DEM 100 and 150, take-off DEM 100
const baked = bakeTerrainFollow(wps, [100, 150]);
if (!baked) throw new Error("bakeTerrainFollow returned null");
if (baked[0].height !== 50 || baked[1].height !== 100)
  throw new Error(`terrain bake wrong: ${baked.map((w) => w.height)}`);
if (bakeTerrainFollow(wps, [null, null]) !== null) throw new Error("no coverage should return null");

// Overlap: a 3-line synthetic lawnmower grid with 40 m spacing
const gridLine: { latitude: number; longitude: number; height: number }[] = [];
for (let line = 0; line < 3; line++) {
  const lat = 22.3 + line * (40 / 110540);
  const a = { latitude: lat, longitude: 114.17, height: 80 };
  const b = { latitude: lat, longitude: 114.171, height: 80 };
  if (line % 2 === 0) gridLine.push(a, b);
  else gridLine.push(b, a);
}
const est = estimateLineSpacing(gridLine);
if (!est || Math.abs(est.spacingM - 40) > 1.5 || est.lines !== 3)
  throw new Error(`line spacing estimate wrong: ${JSON.stringify(est)}`);
const s22 = SENSORS.find((x) => x.id === "m3-4-3-20")!;
const ov = computeOverlap(gridLine, s22, 21.2)!;
if (!ov || Math.abs(ov2(ov.sideOverlap) - 65) > 2)
  throw new Error(`side overlap wrong: ${JSON.stringify(ov)}`);
function ov2(n: number | null) { return Math.round((n ?? 0) * 100); }
if (Math.abs(ov2(ov.forwardOverlap) - 75) > 2)
  throw new Error(`forward overlap wrong: ${JSON.stringify(ov)}`);

// PDF writer: valid header / EOF / xref offset
const pdfBytes = textToPdf(["Mission brief", "A line with (parens) and CJK 測試", "x".repeat(200)]);
let pdfText = "";
for (const b of pdfBytes) pdfText += String.fromCharCode(b);
if (!pdfText.startsWith("%PDF-1.4") || !pdfText.endsWith("%%EOF\n"))
  throw new Error("PDF header/footer invalid");
const sx = /startxref\n(\d+)/.exec(pdfText);
if (!sx || pdfText.slice(Number(sx[1]), Number(sx[1]) + 4) !== "xref")
  throw new Error("PDF xref offset invalid");

// Video-to-3DGS overlap: 4/3" 20MP at 30 m, 2.8 m/s, 3 fps extract
const vv = computeVideoOverlap({
  sensor: s22, altitudeM: 30, speedMs: 2.8, extractFps: 3,
  lineSpacingM: 10, capture: "video", targetOverlap: 0.8,
})!;
if (Math.abs(vv.frameSpacingM - 0.933) > 0.02) throw new Error(`frame spacing wrong: ${vv.frameSpacingM}`);
if (vv.forwardOverlap! < 0.95) throw new Error(`video forward overlap wrong: ${vv.forwardOverlap}`);
if (Math.abs(vv.maxSpeedMs! - 0.2 * 31.66 * 3) > 0.5) throw new Error(`max speed wrong: ${vv.maxSpeedMs}`);
const v360 = computeVideoOverlap({
  sensor: s22, altitudeM: 30, speedMs: 2.8, extractFps: 3,
  lineSpacingM: null, capture: "video360", targetOverlap: 0.8,
})!;
if (v360.footprintAlongM !== 60 || v360.forwardOverlap! < 0.97)
  throw new Error(`360 overlap wrong: ${JSON.stringify(v360)}`);
// Slow speed must flag below-target overlap with an fps recommendation
const slow = computeVideoOverlap({
  sensor: s22, altitudeM: 30, speedMs: 15, extractFps: 1,
  lineSpacingM: null, capture: "video", targetOverlap: 0.8,
})!;
if (slow.forwardOverlap! >= 0.8 || !slow.notes.some((n) => /raise extraction/.test(n)))
  throw new Error(`low-overlap note missing: ${JSON.stringify(slow)}`);

// Corridor: 200 m east centreline, 40 m wide, 10 m spacing → 5 passes
const corridorPath: [number, number][] = [];
for (let i = 0; i <= 20; i++) corridorPath.push([22.3, 114.17 + i * 0.0001]);
const corr = generateCorridor({ path: corridorPath, widthM: 40, lineSpacingM: 10, altitude: 50, addPhotos: true });
if (corr.waypoints.length < 15) throw new Error(`corridor too few wp: ${corr.waypoints.length}`);
const lats = corr.waypoints.map((w) => w.latitude);
const spanM = (Math.max(...lats) - Math.min(...lats)) * 110540;
if (Math.abs(spanM - 40) > 3) throw new Error(`corridor width wrong: ${spanM}`);
if (Math.abs((corr.waypoints[0].latitude - 22.3) * 110540) > 21)
  throw new Error("first pass not on corridor edge");
if (!corr.waypoints[0].actions.some((a) => a.actionType === "takePhoto"))
  throw new Error("corridor photo action missing");

// Building clearance: wp inside a 50 m building at 30 m → hit; above 60 m → ok
const sq: number[][] = [
  [114.169, 22.299],
  [114.171, 22.299],
  [114.171, 22.301],
  [114.169, 22.301],
  [114.169, 22.299],
];
const bldg = [{ properties: { name: "Test Tower", kind: "Tower", topHeight: 50 }, geometry: { type: "Polygon" as const, coordinates: [sq] } }];
const hitLow = checkBuildingClearance([{ index: 0, latitude: 22.3, longitude: 114.17 }], [30], bldg);
if (hitLow.length !== 1 || !hitLow[0].inside) throw new Error(`clearance should hit inside building: ${JSON.stringify(hitLow)}`);
const hitHigh = checkBuildingClearance([{ index: 0, latitude: 22.3, longitude: 114.17 }], [65], bldg);
if (hitHigh.length !== 0) throw new Error("clearance should pass above the roof + margin");
// ~8 m east of the ring edge (114.171 + 0.00008° ≈ 8.2 m)
const hitNear = checkBuildingClearance([{ index: 0, latitude: 22.3, longitude: 114.17108 }], [40], bldg);
if (hitNear.length !== 1 || hitNear[0].inside) throw new Error(`near-miss clearance wrong: ${JSON.stringify(hitNear)}`);

// Export formats
const kml = buildKml("Test mission", wps, [{ name: "Gate", latitude: 22.3, longitude: 114.17, height: 10 }], [{ name: "Crane", description: "tall", vertices: [[22.3, 114.17], [22.3, 114.171], [22.301, 114.171]] }]);
if (!kml.includes("<LineString>") || !kml.includes("Gate") || !kml.includes("<Polygon>") || !kml.trim().endsWith("</kml>"))
  throw new Error("KML output invalid");
const gj = buildMissionGeoJson(wps, [], []) as { features: { properties: { kind: string } }[] };
if (gj.features.length !== wps.length + 1 || gj.features[0].properties.kind !== "flightpath")
  throw new Error(`GeoJSON features wrong: ${gj.features.length}`);
const mj = JSON.parse(buildMissionJson({ name: "Test", config: { a: 1 }, waypoints: wps }));
if (mj.waypoints.length !== wps.length || mj.name !== "Test") throw new Error("mission JSON wrong");
const wpCsv = buildWaypointsCsv(wps);
if (!wpCsv.startsWith("index,name,latitude,longitude,height_m") || wpCsv.trim().split("\n").length !== wps.length + 1)
  throw new Error("CSV wrong");

// Import round-trips: JSON, GeoJSON, KML + generic KMZ zip header
const rtJson = importMissionText(buildMissionJson({ name: "Test", config: { a: 1 }, waypoints: wps }), "x");
if (!rtJson || rtJson.waypoints.length !== wps.length || rtJson.name !== "Test" || rtJson.config?.a !== 1)
  throw new Error("JSON import round-trip failed");
const rtGeo = importMissionText(
  JSON.stringify(buildMissionGeoJson(wps, [{ name: "Gate", latitude: 22.3, longitude: 114.17, height: 10 }], [{ name: "Crane", description: "t", vertices: [[22.3, 114.17], [22.3, 114.171], [22.301, 114.171]] }])),
  "x",
);
if (!rtGeo || rtGeo.waypoints.length !== wps.length || rtGeo.pois.length !== 1 || rtGeo.obstacles.length !== 1)
  throw new Error(`GeoJSON import round-trip failed: ${JSON.stringify(rtGeo && { w: rtGeo.waypoints.length, p: rtGeo.pois.length, o: rtGeo.obstacles.length })}`);
const rtKml = importMissionText(kml, "x");
if (!rtKml || rtKml.waypoints.length !== wps.length + 2 || rtKml.obstacles.length !== 1)
  throw new Error(`KML import round-trip failed: ${JSON.stringify(rtKml && { w: rtKml.waypoints.length, o: rtKml.obstacles.length })}`);
const kmzBytes = buildGenericKmz(kml);
if (!(kmzBytes[0] === 0x50 && kmzBytes[1] === 0x4b) || kmzBytes.length < kml.length)
  throw new Error("generic KMZ zip header wrong");

// 360 drone sensors: Avata 360 / Antigravity A1 map to dual-200° sensors
const s360 = defaultSensorForDrone(100, 11);
const sA1 = defaultSensorForDrone(100, 12);
if (!s360?.dualLens360 || s360.lensFovDeg !== 200 || !sA1?.dualLens360)
  throw new Error("360 drone sensors missing");
const plan360 = planGrid(s360, 60, DELIVERABLES[0]);
if (!(plan360.gsdCmPx > 0) || !(plan360.footprintWM > 0))
  throw new Error("360 plan not finite");

console.log("hkPlanner self-check ✅ (GSD, spacing, overlap, video overlap, 3DGS, corridor, building clearance, compliance, Litchi CSV, exports, imports, terrain bake, PDF)");
