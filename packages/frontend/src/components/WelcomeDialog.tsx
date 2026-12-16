import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "missiongrid_welcome_dismissed";

const HIGHLIGHTS = [
  "CAD eSUA RFZ zones, LandsD terrain + building clearance, HKO weather, Cap. 448G checks",
  "Guided planner for ortho / mesh / 3DGS / 360 + overlap & GSD calculator",
  "KMZ, Litchi CSV, KML / GeoJSON / CSV exports + PDF mission brief",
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
        <div className="px-5 pt-4 pb-2 space-y-3">
          <p className="text-sm text-muted-foreground leading-relaxed">
            A personal Hong Kong localized secondary development based on
            DroneRoute (MIT). Draw a site, let the planner suggest altitude,
            spacing and overlaps, check airspace and terrain, then export.
          </p>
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
          <p className="text-[11px] text-muted-foreground">
            New here? The 1-minute interactive tour points at every part of the
            screen.
          </p>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 flex flex-col gap-2">
          <Button
            onClick={() => {
              dismiss();
              window.dispatchEvent(new Event("mg:start-tour"));
            }}
            className="w-full h-9 text-sm"
          >
            Take the 1-min tour
          </Button>
          <Button
            variant="outline"
            onClick={dismiss}
            className="w-full h-8 text-xs"
          >
            Skip — start planning
          </Button>
        </div>
      </div>
    </div>
  );
}
