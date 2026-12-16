import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "missiongrid_welcome_dismissed";

const HIGHLIGHTS = [
  "CAD eSUA restricted flying zones (daily refresh) + HKAIP AIP SUP notices",
  "LandsD DTM terrain follow, elevation profile and building clearance warnings",
  "HKO 9-day wind forecast, daylight window and Cap. 448G limits",
  "Guided planner for ortho, 3D mesh, 3DGS video and 360 orbit (GSD / overlap)",
  "DJI KMZ, Litchi CSV, KML, GeoJSON, JSON, CSV export + PDF mission brief",
];

export function WelcomeDialog() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!localStorage.getItem(STORAGE_KEY)) {
      setVisible(true);
    }
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, "1");
    setVisible(false);
  };

  // Close on Escape key
  useEffect(() => {
    if (!visible) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={dismiss}
    >
      <div
        className="bg-card border border-border rounded-lg shadow-[0_0_60px_rgba(59,130,246,0.3)] w-full max-w-md mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 pt-5 pb-0">
          <div className="flex items-center gap-2.5">
            <img
              src="/icon.png"
              alt="MissionGrid"
              className="h-7 w-7 rounded-md"
            />
            <div>
              <h2 className="text-base font-bold leading-tight">
                Welcome to MissionGrid
              </h2>
              <p className="text-[10px] text-muted-foreground">
                Hong Kong localized drone mission planner
              </p>
            </div>
          </div>
          <button
            onClick={dismiss}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pt-4 pb-2 space-y-4">
          <p className="text-sm text-muted-foreground leading-relaxed">
            A personal secondary development based on DroneRoute (MIT),
            localized for Hong Kong. Draw a site, let the planner suggest
            altitude, spacing and overlaps, check airspace and terrain, then
            export and fly.
          </p>

          <div className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Localized for Hong Kong
            </h3>
            <ul className="space-y-1">
              {HIGHLIGHTS.map((h) => (
                <li
                  key={h}
                  className="text-xs text-muted-foreground leading-relaxed pl-3 relative before:content-['•'] before:absolute before:left-0 before:text-cyan-400"
                >
                  {h}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Quick start
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              <span className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                  W
                </kbd>
                Add waypoint
              </span>
              <span className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                  P
                </kbd>
                Add POI
              </span>
              <span className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                  O
                </kbd>
                Orbit template
              </span>
              <span className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                  G
                </kbd>
                Grid survey
              </span>
              <span className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                  C
                </kbd>
                Corridor survey
              </span>
              <span className="flex items-center gap-2">
                <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded border border-border">
                  Esc
                </kbd>
                Cancel / deselect
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Open the <span className="text-foreground">? Help</span> button in
              the header for the full walkthrough, localized features and
              shortcuts.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-4">
          <Button onClick={dismiss} className="w-full h-9 text-sm">
            Get started
          </Button>
        </div>
      </div>
    </div>
  );
}
