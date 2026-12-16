# MissionGrid — Hong Kong drone mission planner

<img src="overlapgrid.png" alt="MissionGrid" width="120" />

A Hong Kong localized drone mission planner, built as a personal secondary
development on top of [DroneRoute](https://github.com/fcsonline/droneroute)
(MIT licence). It extends the upstream planner with Hong Kong airspace,
terrain, weather and compliance data, photogrammetry / 3DGS planning tools,
and local export formats.

Live: **https://droneroute.cyruschu.com/**

## Hong Kong localized features

- **CAD eSUA restricted flying zones** — Restricted Flying Zones and Aerodrome
  Zones from the CAD drone map, refreshed daily; zones are time-filtered by
  their effective dates.
- **HKAIP AIP SUP notices** — daily snapshot of AIP Supplements that mention
  drones / RFP / RFZ, with PDF links.
- **LandsD DTM terrain follow** — 25 m digital terrain model baked into
  waypoint heights (relative to the take-off point) plus an elevation profile
  along the flight line.
- **Building clearance** — LandsD building footprints (CSDI) with TopHeight;
  waypoints are checked against building roofs (inside footprint or within
  12 m) with a 10 m vertical margin.
- **HKO weather & daylight** — 9-day wind forecast from the Hong Kong
  Observatory open data, sunrise / sunset and the daylight window.
- **Cap. 448G compliance** — category (A1 / A2) checks on altitude, speed and
  drone weight, shown as warnings.
- **Keyless basemaps** — LandsD aerial imagery with place-name labels (default),
  LandsD topographic map and Esri imagery via MapLibre; no map token required.
- **Layer widget** — CAD eSUA RFZ zones on by default with legend, LandsD
  building footprints (TopHeight, colour-coded) overlay.
- **Map search** — Hong Kong Address Lookup Service (ALS) address / building
  lookup with fly-to and pin.
- **3D toggle** — switches the map to the LandsD 3D Visualisation Map
  (Open3Dhk textured 3D model) with the mission route drawn on top.
  Quality presets (Fast / Balanced / Detail), building + RFZ layer toggles,
  add waypoints / POIs by clicking, and measure distance / area / elevation
  directly in 3D. Search flies the 3D camera too.
- **Interactive 1-minute tour** (spotlight walkthrough) on first visit; Help dialog kept short.
- **Measure widgets** — distance, area and terrain elevation (HK DTM) in both
  2D and 3D.
- **Map search** — HK Address Lookup (ALS) for addresses plus place-name
  search (peaks, parks, attractions). Collapsible sidebar (auto-collapses on
  narrow screens).
- **Building clearance** — CSDI LandsD building footprints up to district scale
  (0.15° / 6,000 features per query) with a warning when coverage is partial.
- **Global flight speed** — one speed for all waypoints; an Advanced toggle
  enables per-waypoint overrides. DJI Avata 360 (dual-lens 360°) defaults the
  gimbal pitch to ±90°.
- **Drone models** — 32 models including consumer and older models
  (Mini 2 SE, Lito X1, Avata …) with a warning when WPML is not supported.
  360° drones (DJI Avata 360, Insta360 Antigravity A1): dual fixed ~200° lenses
  (−90° / +90°), per-lens sensor specs, gimbal pitch locked to ±90°.
- **Guided planner** — pick a deliverable (orthophoto, 3D mesh, 3DGS from
  video, 360 orbit), enter a target GSD or overlaps, and get altitude, line
  spacing, speed and photo interval. Corridor, grid, orbit, facade and pencil
  templates.
- **Overlap check** — forward / side overlap, GSD, footprint, line spacing and
  estimated scan lines computed from the mission geometry.
- **3DGS from video** — video speed and frame-extraction rate planning with
  forward / side overlap limits and shooting parameters.
- **AI assistant (human in the loop)** — describe the job in English or
  Cantonese; the assistant proposes settings that you review and apply.
- **Exports** — KMZ (DJI WPML), KMZ (generic KML), KML, GeoJSON, JSON, CSV,
  Litchi CSV, and a PDF mission brief. Imports accept KMZ, KML, GeoJSON and
  mission JSON.

## How to use

1. Open the app — the map starts over Hong Kong. Draw waypoints (`W`) or a
   template: grid (`G`), orbit (`O`), facade (`F`), corridor (`C`), pencil
   (`Z`).
2. In the **Guided planner**, choose a deliverable and target GSD / overlaps,
   then apply the suggested altitude, spacing and speed.
3. Optional: enable **Terrain follow (HK DTM)** so waypoint heights follow the
   ground; check the **elevation profile** and **Overlap check**.
4. Review **warnings** (airspace zones, Cap. 448G limits, building clearance)
   and the **Environment** panel (sun, daylight window, wind, AIP SUP).
5. Export KMZ / Litchi CSV / KML / GeoJSON / JSON / CSV and the PDF mission
   brief. Sign in to save missions and generate share links.

## Development

Requires Node.js 22+ and npm 10+.

```bash
npm install
npm run build -w packages/shared
npm run dev
```

Build and run the backend / frontend from `packages/backend` and
`packages/frontend`. The backend exposes `/api/health`, `/api/terrain`,
`/api/clearance/buildings`, `/api/airspace/{zones,providers,notices}`,
`/api/assistant/plan` and `/api/open3d/*` (key proxy).

Data refresh scripts live in `packages/backend/scripts/`:
`refresh-cad-rfz.mjs` (daily CAD RFZ snapshot) and `refresh-aip-sup.mjs`
(daily HKAIP AIP SUP snapshot).

## Attribution & licence

This project is a secondary development based on
[DroneRoute](https://github.com/fcsonline/droneroute) by fcsonline, used under
the MIT licence. The original licence text is kept in [LICENSE](LICENSE).
Hong Kong localization, additional planning tools and data integrations are
by [Cyrus Chu](https://github.com/Cyruschu430).

Data sources: CAD eSUA (Restricted Flying Zones), LandsD (DTM, building
footprints, 3D spatial data), Hong Kong Observatory, OpenStreetMap. Please
check the latest CAD and HKAIP publications before every flight.
