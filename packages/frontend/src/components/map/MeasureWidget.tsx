import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ruler, Pentagon, Mountain, X } from "lucide-react";
import { Source, Layer, useMap } from "react-map-gl/maplibre";
import { sampleTerrain } from "@/lib/terrain";

type Mode = "distance" | "area" | "elevation" | null;
type Pt = [number, number]; // [lng, lat]

export function haversineM(a: Pt, b: Pt): number {
  const R = 6371000;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLng = ((b[0] - a[0]) * Math.PI) / 180;
  const lat1 = (a[1] * Math.PI) / 180;
  const lat2 = (b[1] * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function pathLengthM(pts: Pt[]): number {
  let d = 0;
  for (let i = 1; i < pts.length; i++) d += haversineM(pts[i - 1], pts[i]);
  return d;
}

/** Equirectangular projection around the centroid + shoelace area (m²). */
export function polygonAreaM2(pts: Pt[]): number {
  if (pts.length < 3) return 0;
  const lat0 = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const mPerLat = 110540;
  const mPerLng = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = pts.map(([lng, lat]) => [lng * mPerLng, lat * mPerLat]);
  let sum = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % xy.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

export function fmtDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`;
}

/** Basic map widgets: distance, area and terrain elevation measurement. */
export function MeasureWidget() {
  const { current: map } = useMap();
  const [mode, setMode] = useState<Mode>(null);
  const [pts, setPts] = useState<Pt[]>([]);
  const [elevM, setElevM] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const modeRef = useRef<Mode>(null);
  modeRef.current = mode;

  const reset = useCallback(() => {
    setPts([]);
    setElevM(null);
  }, []);

  const toggle = useCallback(
    (m: Mode) => {
      reset();
      setMode((cur) => (cur === m ? null : m));
    },
    [reset],
  );

  useEffect(() => {
    if (!map) return;
    const handler = (e: { lngLat: { lng: number; lat: number } }) => {
      const m = modeRef.current;
      if (!m) return;
      const p: Pt = [e.lngLat.lng, e.lngLat.lat];
      if (m === "elevation") {
        setPts([p]);
        setBusy(true);
        sampleTerrain([[p[1], p[0]]])
          .then((r) => setElevM(r[0] ?? null))
          .catch(() => setElevM(null))
          .finally(() => setBusy(false));
        return;
      }
      setPts((prev) => [...prev, p]);
    };
    map.on("click", handler as any);
    return () => {
      map.off("click", handler as any);
    };
  }, [map]);

  // Cursor + Escape
  useEffect(() => {
    if (!map) return;
    const canvas = map.getCanvas();
    if (mode) canvas.style.cursor = "crosshair";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modeRef.current) {
        setMode(null);
        reset();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      canvas.style.cursor = "";
    };
  }, [map, mode, reset]);

  const geojson = useMemo(() => {
    const feats: unknown[] = [];
    if (mode === "area" && pts.length >= 3) {
      feats.push({
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [[...pts, pts[0]]] },
      });
    } else if (mode === "distance" && pts.length >= 2) {
      feats.push({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: pts },
      });
    }
    for (const p of pts) {
      feats.push({
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: p },
      });
    }
    return { type: "FeatureCollection" as const, features: feats as never[] };
  }, [mode, pts]);

  const dist = mode === "distance" ? pathLengthM(pts) : 0;
  const area = mode === "area" ? polygonAreaM2(pts) : 0;
  const active = mode !== null;

  return (
    <>
      {!active && null}
      {active && (
        <Source id="measure" type="geojson" data={geojson as any}>
          <Layer
            id="measure-fill"
            type="fill"
            filter={["==", ["geometry-type"], "Polygon"]}
            paint={{ "fill-color": "#5e6ad2", "fill-opacity": 0.18 }}
          />
          <Layer
            id="measure-line"
            type="line"
            filter={["in", ["geometry-type"], ["literal", ["LineString", "Polygon"]]]}
            paint={{ "line-color": "#8b95ff", "line-width": 2 }}
          />
          <Layer
            id="measure-point"
            type="circle"
            filter={["==", ["geometry-type"], "Point"]}
            paint={{
              "circle-radius": 4.5,
              "circle-color": "#0b0c0e",
              "circle-stroke-color": "#8b95ff",
              "circle-stroke-width": 2,
            }}
          />
        </Source>
      )}

      <div className="absolute bottom-9 right-4 z-20 rounded-lg bg-[#0b0c0e]/95 border border-white/10 shadow-xl shadow-black/40 backdrop-blur text-xs text-foreground">
        <div className="flex items-center gap-0.5 p-1">
          <span className="px-2 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            Measure
          </span>
          <button
            onClick={() => toggle("distance")}
            title="Measure distance"
            aria-label="Measure distance"
            className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${mode === "distance" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-white/5"}`}
          >
            <Ruler className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => toggle("area")}
            title="Measure area"
            aria-label="Measure area"
            className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${mode === "area" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-white/5"}`}
          >
            <Pentagon className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => toggle("elevation")}
            title="Check terrain elevation (HK DTM)"
            aria-label="Check terrain elevation"
            className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${mode === "elevation" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-white/5"}`}
          >
            <Mountain className="h-3.5 w-3.5" />
          </button>
          {active && (
            <button
              onClick={() => {
                reset();
              }}
              title="Clear measurement"
              aria-label="Clear measurement"
              className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {mode === "distance" && (
          <div className="px-3 pb-2 -mt-0.5 text-[11px] text-muted-foreground">
            {pts.length === 0
              ? "Click points on the map"
              : `${fmtDist(dist)} · ${pts.length} pt${pts.length > 1 ? "s" : ""}`}
          </div>
        )}
        {mode === "area" && (
          <div className="px-3 pb-2 -mt-0.5 text-[11px] text-muted-foreground">
            {pts.length < 3
              ? "Click at least 3 points"
              : `${area >= 10000 ? `${(area / 10000).toFixed(2)} ha · ` : ""}${Math.round(area).toLocaleString()} m²`}
          </div>
        )}
        {mode === "elevation" && (
          <div className="px-3 pb-2 -mt-0.5 text-[11px] text-muted-foreground">
            {busy
              ? "Reading HK DTM…"
              : pts.length === 0
                ? "Click a point on the map"
                : elevM == null
                  ? "No HK DTM coverage here"
                  : `Terrain elevation: ${elevM.toFixed(1)} m`}
          </div>
        )}
      </div>
    </>
  );
}
