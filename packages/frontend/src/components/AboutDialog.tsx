import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { X, ShieldCheck, TriangleAlert } from "lucide-react";
import { GithubIcon } from "@/components/icons/GithubIcon";

interface AboutDialogProps {
  onClose: () => void;
}

const HOW_TO: { title: string; body: string }[] = [
  {
    title: "1. Draw",
    body: "Click the map for waypoints (W), or use a template: G grid · O orbit · F facade · C corridor · Z pencil. P adds a POI.",
  },
  {
    title: "2. Plan",
    body: "Pick the drone in Mission settings, open Guided for ortho / mesh / 3DGS / 360, then check Overlap, terrain follow and warnings.",
  },
  {
    title: "3. Check",
    body: "Sun & weather gives daylight, HKO forecast, wind go/no-go and AIP SUP notices; Warnings lists RFZ, Cap. 448G and building clearance.",
  },
  {
    title: "4. Export",
    body: "KMZ (DJI WPML), Litchi CSV, KML / GeoJSON / CSV, or a PDF mission brief. Sign in to save and share.",
  },
];

const LOCALIZED = [
  "CAD eSUA restricted flying zones on the map (daily refresh) + HKAIP AIP SUP notices",
  "LandsD DTM terrain follow, elevation profile and CSDI building clearance warnings",
  "HKO wind/weather forecast, daylight window and Cap. 448G A1 / A2 checks",
  "32 drone models (searchable) incl. consumer and 360° dual-lens drones; global speed with Advanced per-waypoint override",
  "Guided planner: ortho, 3D mesh, 3DGS video / 360 orbit (GSD, overlap, spacing) + AI assistant (human in the loop)",
  "LandsD 3D Visualisation Map (Open3Dhk textured) with quality presets, RFZ layer, search, measure and add-WP in 3D",
  "Map search: HK address lookup (ALS) + place names; measure distance / area / HK DTM elevation in 2D and 3D",
  "Exports: KMZ (WPML, blocked for unsupported drones), generic KMZ, KML, GeoJSON, JSON, CSV, Litchi CSV, PDF brief",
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

          <Button
            variant="outline"
            size="sm"
            className="w-full h-8 text-xs gap-1.5"
            onClick={() => {
              onClose();
              window.dispatchEvent(new Event("mg:start-tour"));
            }}
          >
            ▶ Start interactive tour
          </Button>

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
