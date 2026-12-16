import { useEffect } from "react";
import { X, ShieldCheck, TriangleAlert } from "lucide-react";
import { GithubIcon } from "@/components/icons/GithubIcon";

interface AboutDialogProps {
  onClose: () => void;
}

const HOW_TO: { title: string; body: string }[] = [
  {
    title: "1. Draw the site",
    body: "Add waypoints with W, or draw a template on the map: G grid survey, O orbit, F facade, C corridor, Z pencil path. Points of interest (P) and no-fly obstacles can be drawn too.",
  },
  {
    title: "2. Pick a deliverable",
    body: "In the Guided panel choose Orthophoto, 3D mesh, 3DGS from video or 360 orbit. Enter the target GSD or overlaps; the planner computes altitude, line spacing, speed and photo interval. Apply fills the settings for you — you can still tweak every value.",
  },
  {
    title: "3. Check terrain, overlap & safety",
    body: "Turn on Terrain follow (HK DTM) so waypoint heights follow the ground. Read the elevation profile and the Overlap check. Warnings list CAD restricted flying zones, Cap. 448G limits and building clearance conflicts.",
  },
  {
    title: "4. Check sun, weather & notices",
    body: "The Environment panel shows the Hong Kong daylight window, sun position, 9-day HKO wind forecast and the latest HKAIP AIP SUP notices for drones.",
  },
  {
    title: "5. Export & fly",
    body: "Export ▾ gives KMZ (DJI WPML), KMZ (generic KML), KML, GeoJSON, JSON and CSV; Litchi CSV for DJI Fly / Pilot 2; Mission brief downloads a PDF. Import accepts KMZ, KML, GeoJSON and mission JSON.",
  },
  {
    title: "6. Save & share",
    body: "Sign in to save routes to your account and generate a read-only share link that opens in the editor or exports directly.",
  },
];

const LOCALIZED = [
  "CAD eSUA restricted flying zones (Cap. 448G, shown on the map) — refreshed daily from the CAD drone map, plus HKAIP AIP SUP notices",
  "LandsD 25 m DTM terrain follow and elevation profile",
  "LandsD building footprints (CSDI) with TopHeight — building clearance warnings",
  "Hong Kong Observatory wind forecast (9 days), sunrise / sunset and daylight window",
  "Cap. 448G category checks — A1 (≤250 g) / A2 limits on height, speed and distance",
  "3D toggle switches the map to the LandsD 3D Visualisation Map — non-textured models (Open3Dhk) — with the route drawn on top; quality presets (Fast / Balanced / Detail), RFZ + building layer toggles, add waypoints/POIs directly in 3D",
  "Measure widgets: distance, area and terrain elevation (HK DTM) — in both 2D and 3D",
  "Keyless basemaps: LandsD imagery + labels, LandsD topographic, Esri imagery — no map token",
  "Layers panel: CAD eSUA RFZ zones on by default, LandsD building footprints (TopHeight) overlay",
  "Map search: HK Address Lookup Service (ALS) address / building lookup plus place-name search (peaks, parks, attractions), working in 2D and 3D",
  "Collapsible sidebar (auto-collapses on narrow screens) for more map room; self-hosted password reset via emailed link",
  "32 drone models including consumer / older models (Mini 2 SE, Lito X1, Avata, Avata 360, Antigravity A1) with a WPML unsupported warning; 360° drones default gimbal pitch to ±90° (dual ~200° lenses)",
  "Global flight speed applied to all waypoints, with an Advanced toggle for per-waypoint speed",
  "3DGS planning: speed, frame extraction rate, forward / side overlap limits, 8K 60 fps shooting parameters",
  "AI assistant (human in the loop): describe the job in English or Cantonese, review the suggestion, then apply it yourself",
  "GSD / overlap calculator from the OverlapGrid maths",
];

const SHORTCUTS: [string, string][] = [
  ["W", "Add waypoint"],
  ["P", "Add POI"],
  ["O", "Orbit template"],
  ["G", "Grid survey"],
  ["F", "Facade scan"],
  ["C", "Corridor survey"],
  ["Z", "Pencil path"],
  ["Esc", "Cancel / deselect"],
  ["Del", "Remove selected"],
];

export function AboutDialog({ onClose }: AboutDialogProps) {
  // Close on Escape key — use capture phase so this fires before global shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose]);

  const sha = typeof __COMMIT_SHA__ !== "undefined" ? __COMMIT_SHA__ : "dev";
  const version =
    typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-lg shadow-[0_0_60px_rgba(59,130,246,0.3)] w-full max-w-lg mx-4 max-h-[86vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-0 sticky top-0 bg-card">
          <div className="flex items-center gap-2.5">
            <img
              src="/icon.png"
              alt="MissionGrid"
              className="h-7 w-7 rounded-md"
            />
            <div>
              <h2 className="text-base font-bold leading-tight">MissionGrid</h2>
              <p className="text-[10px] text-muted-foreground">
                Hong Kong localized drone mission planner
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pt-4 pb-2 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            A personal, non-commercial secondary development built on{" "}
            <a
              href="https://github.com/fcsonline/droneroute"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-foreground"
            >
              DroneRoute
            </a>{" "}
            (MIT licence), localized for planning drone missions in Hong Kong.
          </p>

          {/* Version */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>Version</span>
            <a
              href={`https://github.com/Cyruschu430/droneroute/commit/${sha}`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono bg-muted px-1.5 py-0.5 rounded border border-border hover:text-foreground transition-colors"
            >
              v{version} · {sha}
            </a>
          </div>

          {/* How to use */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              How to use
            </h3>
            <ol className="space-y-2">
              {HOW_TO.map((s) => (
                <li key={s.title} className="text-xs leading-relaxed">
                  <span className="font-medium text-foreground">{s.title}</span>{" "}
                  <span className="text-muted-foreground">{s.body}</span>
                </li>
              ))}
            </ol>
          </section>

          {/* HK localized features */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Hong Kong localized features
            </h3>
            <ul className="space-y-1.5">
              {LOCALIZED.map((f) => (
                <li
                  key={f}
                  className="text-xs text-muted-foreground leading-relaxed pl-3 relative before:content-['•'] before:absolute before:left-0 before:text-cyan-400"
                >
                  {f}
                </li>
              ))}
            </ul>
          </section>

          {/* Shortcuts */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Shortcuts
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
              {SHORTCUTS.map(([k, label]) => (
                <span key={k} className="flex items-center gap-2 text-muted-foreground">
                  <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                    {k}
                  </kbd>
                  {label}
                </span>
              ))}
            </div>
          </section>

          {/* Links */}
          <div className="flex flex-col gap-2 pt-1 border-t border-border">
            <a
              href="https://github.com/Cyruschu430/droneroute"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <GithubIcon className="h-4 w-4 shrink-0" />
              GitHub — Cyrus Chu (secondary development)
            </a>
            <a
              href="https://github.com/Cyruschu430/droneroute/blob/main/PRIVACY.md"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Privacy &amp; data — what is stored and where
            </a>
          </div>

          {/* Disclaimer */}
          <div className="flex gap-2 pt-2 border-t border-border">
            <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-amber-500 mt-0.5" />
            <p className="text-[10px] text-muted-foreground leading-relaxed">
              <span className="text-amber-500 font-medium">
                Personal test build.
              </span>{" "}
              Provided "as is" without warranty. Always check CAD / HKAIP
              notices and verify mission parameters before flying.
            </p>
          </div>
        </div>

        {/* Footer spacer */}
        <div className="px-5 py-3" />
      </div>
    </div>
  );
}
