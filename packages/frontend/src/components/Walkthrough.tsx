import { useEffect, useState } from "react";
import { X, ChevronLeft, ChevronRight } from "lucide-react";

interface TourStep {
  target: string;
  title: string;
  body: string;
}

const STEPS: TourStep[] = [
  {
    target: '[data-tour="map"]',
    title: "1 · Draw the mission",
    body: "Click the map to drop waypoints (W is always armed), or pick a template in the right toolbar: G grid, O orbit, F facade, C corridor, Z pencil.",
  },
  {
    target: '[data-tour="search"]',
    title: "2 · Search any place",
    body: "Type a Hong Kong address, building or place name (e.g. 太平山) and click a result to fly there.",
  },
  {
    target: '[data-tour="config"]',
    title: "3 · Mission settings",
    body: "Start here: searchable drone model (32 models), global flight speed and height mode. 360° drones lock the gimbal to ±90°.",
  },
  {
    target: '[data-tour="waypoints"]',
    title: "4 · Waypoints & actions",
    body: "Edit altitude, speed, gimbal and per-point actions. Turn on Advanced speed to override the global speed per waypoint.",
  },
  {
    target: '[data-tour="environment"]',
    title: "5 · Sun, weather & AIP",
    body: "Daylight window, HKO forecast, wind go/no-go verdict against your drone rating, and current AIP SUP notices.",
  },
  {
    target: '[data-tour="overlap"]',
    title: "6 · Overlap check",
    body: "Forward / side overlap, GSD and line spacing computed from the actual flight path.",
  },
  {
    target: '[data-tour="elevation"]',
    title: "7 · Elevation profile",
    body: "Ground (HK DTM) versus your flight line below the map — spot terrain conflicts at a glance.",
  },
  {
    target: '[data-tour="export"]',
    title: "8 · Export & fly",
    body: "KMZ for DJI Pilot 2, Litchi CSV for DJI Fly, KML / GeoJSON / CSV and a PDF mission brief. The Guided panel and AI assistant are in the sidebar too.",
  },
  {
    target: '[data-tour="toggle"]',
    title: "9 · 2D / 3D",
    body: "Switch to the LandsD 3D Visualisation Map. Search, RFZ layers, measure tools and adding waypoints work in 3D as well.",
  },
];

/** Lightweight spotlight walkthrough (no dependency): highlights each UI area in turn. */
export function Walkthrough({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  useEffect(() => {
    let stopped = false;
    const measure = () => {
      if (stopped) return;
      const el = document.querySelector(STEPS[i]?.target ?? "");
      if (!el || (el as HTMLElement).offsetParent === null) {
        if (i < STEPS.length - 1) setI(i + 1);
        else onClose();
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      el.scrollIntoView?.({ block: "nearest" });
      setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    measure();
    const timer = setInterval(measure, 400);
    window.addEventListener("resize", measure);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener("resize", measure);
    };
  }, [i, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowRight") {
        setI((v) => Math.min(v + 1, STEPS.length - 1));
      } else if (e.key === "ArrowLeft") {
        setI((v) => Math.max(v - 1, 0));
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const step = STEPS[Math.min(i, STEPS.length - 1)];
  const below =
    rect && rect.y + rect.h + 12 + 200 < (typeof window !== "undefined" ? window.innerHeight : 800);
  const tipLeft = rect
    ? Math.max(12, Math.min(rect.x + rect.w / 2 - 160, window.innerWidth - 332))
    : 24;
  const tipTop = rect
    ? below
      ? rect.y + rect.h + 12
      : Math.max(12, rect.y - 12 - 190)
    : 80;
  const last = i === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[70]">
      {rect && (
        <div
          className="fixed z-[71] rounded-md border-2 border-primary shadow-[0_0_0_9999px_rgba(0,0,0,0.62)] pointer-events-none transition-all duration-200"
          style={{ left: rect.x - 3, top: rect.y - 3, width: rect.w + 6, height: rect.h + 6 }}
        />
      )}
      <div
        className="fixed z-[72] w-[320px] rounded-lg border border-primary/40 bg-card shadow-2xl shadow-black/60 p-4 space-y-3"
        style={{ left: tipLeft, top: tipTop }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="text-[10px] uppercase tracking-[0.14em] text-primary">
              Quick tour · {i + 1} / {STEPS.length}
            </div>
            <h3 className="text-sm font-semibold text-foreground">{step.title}</h3>
          </div>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground shrink-0"
            aria-label="Close tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="text-xs text-muted-foreground leading-relaxed">{step.body}</p>
        <div className="flex items-center justify-between pt-1">
          <button
            onClick={onClose}
            className="text-[11px] text-muted-foreground hover:text-foreground"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setI((v) => Math.max(0, v - 1))}
              disabled={i === 0}
              className="flex items-center gap-1 h-7 px-2 rounded-md border border-border text-[11px] text-foreground hover:bg-secondary/60 disabled:opacity-40"
            >
              <ChevronLeft className="h-3 w-3" /> Back
            </button>
            <button
              onClick={() => (last ? onClose() : setI((v) => v + 1))}
              className="flex items-center gap-1 h-7 px-2.5 rounded-md bg-primary text-primary-foreground text-[11px] font-medium hover:bg-primary/90"
            >
              {last ? "Finish" : "Next"} <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
