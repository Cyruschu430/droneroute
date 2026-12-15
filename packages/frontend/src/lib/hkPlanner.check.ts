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
} from "./hkPlanner";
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
if (hkCategoryForDrone(100).id !== "A1") throw new Error("Mini 4 Pro should be A1");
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

console.log("hkPlanner self-check ✅ (GSD, spacing, 3DGS, compliance, Litchi CSV)");
