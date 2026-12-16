import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Layers, ChevronDown } from "lucide-react";
import { Source, Layer, useMap } from "react-map-gl/maplibre";
import { useAirspaceStore } from "@/store/airspaceStore";
import { BASEMAP_LABELS, type BasemapId } from "@/lib/basemaps";

interface BuildingFeature {
  properties: { name?: string | null; kind?: string | null; topHeight?: number | null };
  geometry: { type: "Polygon"; coordinates: number[][][] };
}

// ponytail: buildings load only when the viewport is small enough for the
// /api/clearance/buildings cap (0.05°); a vector-tile service is the upgrade
// path if citywide footprints are ever needed.
const MAX_SPAN_DEG = 0.05;

/** Layer widget: basemap, CAD eSUA RFZ zones, LandsD building footprints. */
export function LayersPanel({
  basemap,
  onBasemapChange,
}: {
  basemap: BasemapId;
  onBasemapChange: (b: BasemapId) => void;
}) {
  const { current: map } = useMap();
  const airspaceEnabled = useAirspaceStore((s) => s.enabled);
  const setAirspaceEnabled = useAirspaceStore((s) => s.setEnabled);
  const [open, setOpen] = useState(false);
  const [showBuildings, setShowBuildings] = useState(false);
  const [buildings, setBuildings] = useState<BuildingFeature[]>([]);
  const [hint, setHint] = useState<string>("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKeyRef = useRef("");

  const loadBuildings = useCallback(() => {
    if (!map || !showBuildings) return;
    const b = map.getBounds();
    if (!b) return;
    const w = b.getWest();
    const s = b.getSouth();
    const e = b.getEast();
    const n = b.getNorth();
    if (e - w > MAX_SPAN_DEG || n - s > MAX_SPAN_DEG) {
      setHint("Zoom in to load LandsD building footprints");
      return;
    }
    const key = [w, s, e, n].map((v) => v.toFixed(4)).join(",");
    if (key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    setHint("");
    fetch(`/api/clearance/buildings?bbox=${key}`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { features?: BuildingFeature[] }) => setBuildings(d.features ?? []))
      .catch(() => setHint("Building footprints unavailable"));
  }, [map, showBuildings]);

  useEffect(() => {
    if (!map || !showBuildings) return;
    const handler = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(loadBuildings, 350);
    };
    map.on("moveend", handler);
    handler();
    return () => {
      map.off("moveend", handler);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [map, showBuildings, loadBuildings]);

  useEffect(() => {
    if (!showBuildings) {
      setBuildings([]);
      setHint("");
      lastKeyRef.current = "";
    }
  }, [showBuildings]);

  const geojson = useMemo(
    () => ({ type: "FeatureCollection" as const, features: buildings }),
    [buildings],
  );

  return (
    <>
      {showBuildings && buildings.length > 0 && (
        <Source id="landsd-buildings" type="geojson" data={geojson as any}>
          <Layer
            id="landsd-buildings-fill"
            type="fill"
            paint={{
              "fill-color": [
                "interpolate",
                ["linear"],
                ["coalesce", ["get", "topHeight"], 0],
                0,
                "#1e293b",
                30,
                "#334155",
                80,
                "#4f46e5",
                150,
                "#7c3aed",
                250,
                "#be123c",
              ],
              "fill-opacity": 0.45,
            }}
          />
          <Layer
            id="landsd-buildings-outline"
            type="line"
            paint={{ "line-color": "#cbd5e1", "line-width": 0.6, "line-opacity": 0.45 }}
          />
        </Source>
      )}

      <div className="relative z-10">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-1.5 h-9 px-2.5 rounded-md bg-[#0b0c0e]/95 border border-white/10 text-xs text-foreground shadow-lg shadow-black/40 backdrop-blur hover:bg-white/5"
          aria-expanded={open}
        >
          <Layers className="h-3.5 w-3.5" />
          Layers
          <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div className="absolute left-0 top-full mt-1.5 w-60 rounded-lg z-30 bg-[#0b0c0e]/95 border border-white/10 shadow-xl backdrop-blur p-3 space-y-3">
            <div>
              <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground mb-1.5">
                Basemap
              </div>
              <div className="grid grid-cols-1 gap-1">
                {(Object.keys(BASEMAP_LABELS) as BasemapId[]).map((id) => (
                  <label
                    key={id}
                    className="flex items-center gap-2 text-xs text-foreground cursor-pointer py-0.5"
                  >
                    <input
                      type="radio"
                      name="basemap"
                      checked={basemap === id}
                      onChange={() => onBasemapChange(id)}
                      className="accent-[#5e6ad2]"
                    />
                    {BASEMAP_LABELS[id]}
                    {id === "satellite" && (
                      <span className="text-[10px] text-muted-foreground">+ labels</span>
                    )}
                  </label>
                ))}
              </div>
            </div>

            <div className="border-t border-white/10 pt-2">
              <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground mb-1.5">
                Layers
              </div>
              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer py-0.5">
                <input
                  type="checkbox"
                  checked={airspaceEnabled}
                  onChange={(e) => setAirspaceEnabled(e.target.checked)}
                  className="accent-[#5e6ad2]"
                />
                RFZ &amp; airspace (CAD eSUA)
              </label>
              {airspaceEnabled && (
                <div className="pl-5 pt-1 space-y-0.5 text-[10px] text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm bg-red-500/70" /> Prohibited
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-sm bg-orange-500/70" /> Restricted
                  </div>
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer py-0.5 mt-1.5">
                <input
                  type="checkbox"
                  checked={showBuildings}
                  onChange={(e) => setShowBuildings(e.target.checked)}
                  className="accent-[#5e6ad2]"
                />
                Buildings (LandsD TopHeight)
              </label>
              {showBuildings && (
                <div className="pl-5 pt-1 text-[10px] text-muted-foreground">
                  {hint || (
                    <>
                      {buildings.length} buildings · colour by roof height
                      <div className="mt-1 h-1.5 w-32 rounded-sm bg-gradient-to-r from-[#1e293b] via-[#4f46e5] to-[#be123c]" />
                      <div className="flex justify-between w-32">
                        <span>0 m</span>
                        <span>250 m+</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
