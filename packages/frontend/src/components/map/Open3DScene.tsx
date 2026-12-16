import { useEffect, useRef, useState } from "react";
import {
  MousePointerClick,
  Target,
  Ruler,
  Pentagon,
  Mountain,
  X,
  Building2,
  ShieldAlert,
} from "lucide-react";
import { useConfigStore } from "@/store/configStore";
import { useMissionStore } from "@/store/missionStore";
import { sampleTerrain } from "@/lib/terrain";
import {
  haversineM,
  pathLengthM,
  polygonAreaM2,
  fmtDist,
} from "./MeasureWidget";

declare global {
  interface Window {
    Cesium?: any;
    CESIUM_BASE_URL?: string;
  }
}

const CESIUM_VERSION = "1.116";
const CESIUM_BASE = `https://cesium.com/downloads/cesiumjs/releases/${CESIUM_VERSION}/Build/Cesium/`;

function loadCesium(): Promise<any> {
  if (!window.CESIUM_BASE_URL) window.CESIUM_BASE_URL = CESIUM_BASE;
  if (window.Cesium) return Promise.resolve(window.Cesium);
  return new Promise((resolve, reject) => {
    if (!document.querySelector("link[data-cesium]")) {
      const l = document.createElement("link");
      l.rel = "stylesheet";
      l.href = `${CESIUM_BASE}Widgets/widgets.css`;
      l.dataset.cesium = "1";
      document.head.appendChild(l);
    }
    const existing = document.querySelector<HTMLScriptElement>("script[data-cesium]");
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Cesium));
      existing.addEventListener("error", () => reject(new Error("Cesium CDN load failed")));
      return;
    }
    const s = document.createElement("script");
    s.src = `${CESIUM_BASE}Cesium.js`;
    s.async = true;
    s.dataset.cesium = "1";
    s.onload = () => resolve(window.Cesium);
    s.onerror = () => reject(new Error("Cesium CDN load failed"));
    document.head.appendChild(s);
  });
}

type Quality = "fast" | "balanced" | "detailed";
const PRESETS: Record<Quality, { label: string; sse: number; mem: number }> = {
  fast: { label: "Fast", sse: 96, mem: 192 },
  balanced: { label: "Balanced", sse: 72, mem: 320 },
  detailed: { label: "Detail", sse: 48, mem: 512 },
};
const QUALITY_KEY = "hk_3d_quality";

function initialQuality(): Quality {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    if (v === "fast" || v === "balanced" || v === "detailed") return v;
  } catch {
    /* ignore */
  }
  return "fast";
}

type MeasureMode = "distance" | "area" | "elevation" | null;
interface MPt {
  lng: number;
  lat: number;
  h: number;
}

const activeCls =
  "bg-primary text-primary-foreground border-primary hover:bg-primary/90 shadow-lg shadow-primary/20";
const idleCls =
  "bg-[#0b0c0e]/95 text-foreground border-white/10 hover:bg-white/5 backdrop-blur shadow-lg shadow-black/40";

/**
 * 3D mode of the main map: LandsD 3D Visualisation Map — non-textured models
 * (Open3Dhk `t_bi_f1` buildings, proxied through /api/open3d-nt/*) with the
 * mission route on top. The Cesium viewer + tileset are created once; route,
 * measurements, search pin and RFZ polygons update via data sources so moving
 * waypoints never reloads the tileset.
 */
export function Open3DScene({
  flyTarget,
  searchPin,
}: {
  flyTarget?: { lng: number; lat: number; seq: number } | null;
  searchPin?: { lng: number; lat: number } | null;
} = {}) {
  const tilesetUrl = useConfigStore((s) => s.open3dTilesetUrl);
  const waypoints = useMissionStore((s) => s.waypoints);
  const pois = useMissionStore((s) => s.pois);
  const isAddingWaypoint = useMissionStore((s) => s.isAddingWaypoint);
  const isAddingPoi = useMissionStore((s) => s.isAddingPoi);

  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const cesiumRef = useRef<any>(null);
  const tilesetRef = useRef<any>(null);
  const routeDSRef = useRef<any>(null);
  const measureDSRef = useRef<any>(null);
  const pinDSRef = useRef<any>(null);
  const rfzDSRef = useRef<any>(null);
  const handlerRef = useRef<any>(null);
  const fittedRef = useRef(false);

  const [status, setStatus] = useState<string>("loading");
  const [quality, setQuality] = useState<Quality>(initialQuality);
  const qualityRef = useRef<Quality>(quality);
  const [showBuildings, setShowBuildings] = useState(true);
  const [showRfz, setShowRfz] = useState(true);

  const [measureMode, setMeasureMode] = useState<MeasureMode>(null);
  const measureModeRef = useRef<MeasureMode>(null);
  const [pts, setPts] = useState<MPt[]>([]);
  const [elevM, setElevM] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  // ── Create the Cesium viewer + tileset ONCE per tilesetUrl ──────────────
  useEffect(() => {
    if (!tilesetUrl) {
      setStatus("not-configured");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    fittedRef.current = false;
    (async () => {
      try {
        const Cesium = await loadCesium();
        if (cancelled || !containerRef.current) return;
        cesiumRef.current = Cesium;
        const viewer = new Cesium.Viewer(containerRef.current, {
          baseLayer: false,
          baseLayerPicker: false,
          timeline: false,
          animation: false,
          geocoder: false,
          homeButton: false,
          navigationHelpButton: false,
          sceneModePicker: false,
          fullscreenButton: false,
          selectionIndicator: false,
          infoBox: false,
        });
        viewerRef.current = viewer;
        viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0b1220");
        viewer.scene.skyAtmosphere.show = false;
        viewer.camera.setView({
          destination: Cesium.Cartesian3.fromDegrees(114.17, 22.32, 4000),
          orientation: { heading: 0, pitch: Cesium.Math.toRadians(-50), roll: 0 },
        });

        for (const [name, ref] of [
          ["mission", routeDSRef],
          ["measure", measureDSRef],
          ["search-pin", pinDSRef],
        ] as const) {
          const ds = new Cesium.CustomDataSource(name);
          ref.current = ds;
          viewer.dataSources.add(ds);
        }

        const pickAt = (pos: any): MPt | null => {
          const scene = viewer.scene;
          let cart: any = null;
          try {
            const p = scene.pickPosition(pos);
            if (p) cart = Cesium.Cartographic.fromCartesian(p);
          } catch {
            /* pickPosition needs depth texture — fall back below */
          }
          if (!cart) {
            const ray = viewer.camera.getPickRay(pos);
            const p = ray && scene.globe.pick(ray, scene);
            if (p) cart = Cesium.Cartographic.fromCartesian(p);
          }
          if (!cart) {
            const p = viewer.camera.pickEllipsoid(pos, scene.globe.ellipsoid);
            if (p) cart = Cesium.Cartographic.fromCartesian(p);
          }
          if (!cart) return null;
          return {
            lng: Cesium.Math.toDegrees(cart.longitude),
            lat: Cesium.Math.toDegrees(cart.latitude),
            h: Math.max(0, cart.height || 0),
          };
        };

        const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
        handler.setInputAction((click: any) => {
          const p = pickAt(click.position);
          if (!p) return;
          if (measureModeRef.current) {
            handleMeasureRef.current(p);
            return;
          }
          const st = useMissionStore.getState();
          if (st.isAddingWaypoint) {
            st.addWaypoint(p.lat, p.lng);
          } else if (st.isAddingPoi) {
            st.addPoi(p.lat, p.lng);
          }
        }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
        handlerRef.current = handler;

        // ponytail: non-textured buildings branch only (terrain branch is
        // 160M+ vertices and crashes software WebGL). Quality presets trade
        // refinement for tile cache; live-updated below.
        const q = PRESETS[qualityRef.current];
        const tileset = await Cesium.Cesium3DTileset.fromUrl(tilesetUrl, {
          maximumScreenSpaceError: q.sse,
          maximumMemoryUsage: q.mem,
        });
        if (cancelled) return;
        try {
          tileset.style = new Cesium.Cesium3DTileStyle({
            color: "color('#c9ced8', 0.95)",
          });
        } catch {
          /* styling optional */
        }
        viewer.scene.primitives.add(tileset);
        tilesetRef.current = tileset;
        setStatus("ready");
      } catch (e) {
        if (!cancelled) setStatus(`error: ${(e as Error).message}`);
      }
    })();
    return () => {
      cancelled = true;
      try {
        handlerRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      handlerRef.current = null;
      try {
        if (viewerRef.current && !viewerRef.current.isDestroyed()) {
          viewerRef.current.destroy();
        }
      } catch {
        /* ignore */
      }
      viewerRef.current = null;
      tilesetRef.current = null;
      routeDSRef.current = null;
      measureDSRef.current = null;
      pinDSRef.current = null;
      rfzDSRef.current = null;
      cesiumRef.current = null;
    };
  }, [tilesetUrl]);

  // latest measure-click handler for the Cesium event handler closure
  const handleMeasureRef = useRef<(p: MPt) => void>(() => {});
  handleMeasureRef.current = (p: MPt) => {
    const m = measureModeRef.current;
    if (m === "elevation") {
      setPts([p]);
      setBusy(true);
      sampleTerrain([[p.lat, p.lng]])
        .then((r) => setElevM(r[0] ?? null))
        .catch(() => setElevM(null))
        .finally(() => setBusy(false));
      return;
    }
    setPts((prev) => [...prev, p]);
  };

  useEffect(() => {
    measureModeRef.current = measureMode;
    if (measureMode) {
      const st = useMissionStore.getState();
      if (st.isAddingWaypoint) st.setIsAddingWaypoint(false);
      if (st.isAddingPoi) st.setIsAddingPoi(false);
    }
  }, [measureMode]);

  // Escape clears measurement
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && measureModeRef.current) {
        setMeasureMode(null);
        setPts([]);
        setElevM(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Route + POIs update (no viewer rebuild) ──────────────────────────────
  useEffect(() => {
    const Cesium = cesiumRef.current;
    const ds = routeDSRef.current;
    const viewer = viewerRef.current;
    if (status !== "ready" || !Cesium || !ds || !viewer) return;
    ds.entities.removeAll();
    if (waypoints.length >= 2) {
      ds.entities.add({
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArray(
            waypoints.flatMap((w) => [w.longitude, w.latitude]),
          ),
          width: 4,
          clampToGround: true,
          material: Cesium.Color.fromCssColorString("#6366f1"),
        },
      });
    }
    for (const w of waypoints) {
      ds.entities.add({
        position: Cesium.Cartesian3.fromDegrees(w.longitude, w.latitude, w.height),
        point: {
          pixelSize: 7,
          color: Cesium.Color.fromCssColorString("#6366f1"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1,
        },
      });
    }
    for (const p of pois) {
      ds.entities.add({
        position: Cesium.Cartesian3.fromDegrees(p.longitude, p.latitude, p.height ?? 20),
        point: {
          pixelSize: 8,
          color: Cesium.Color.fromCssColorString("#22c55e"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1,
        },
      });
    }
    if (!fittedRef.current && waypoints.length >= 2) {
      fittedRef.current = true;
      const lngs = waypoints.map((w) => w.longitude);
      const lats = waypoints.map((w) => w.latitude);
      const padLng = Math.max(0.004, (Math.max(...lngs) - Math.min(...lngs)) * 0.35);
      const padLat = Math.max(0.004, (Math.max(...lats) - Math.min(...lats)) * 0.35);
      viewer.camera.setView({
        destination: Cesium.Rectangle.fromDegrees(
          Math.min(...lngs) - padLng,
          Math.min(...lats) - padLat,
          Math.max(...lngs) + padLng,
          Math.max(...lats) + padLat,
        ),
        orientation: { heading: 0, pitch: Cesium.Math.toRadians(-45), roll: 0 },
      });
    }
  }, [waypoints, pois, status]);

  // ── Measure entities ─────────────────────────────────────────────────────
  useEffect(() => {
    const Cesium = cesiumRef.current;
    const ds = measureDSRef.current;
    if (!Cesium || !ds) return;
    ds.entities.removeAll();
    if (!measureMode || pts.length === 0) return;
    for (const p of pts) {
      ds.entities.add({
        position: Cesium.Cartesian3.fromDegrees(p.lng, p.lat, p.h + 3),
        point: {
          pixelSize: 7,
          color: Cesium.Color.fromCssColorString("#8b95ff"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1,
        },
      });
    }
    if (measureMode === "area" && pts.length >= 3) {
      ds.entities.add({
        polygon: {
          hierarchy: Cesium.Cartesian3.fromDegreesArrayHeights(
            pts.flatMap((p) => [p.lng, p.lat, p.h + 2]),
          ),
          material: Cesium.Color.fromCssColorString("#5e6ad2").withAlpha(0.25),
          outline: true,
          outlineColor: Cesium.Color.fromCssColorString("#8b95ff"),
        },
      });
    }
    if (measureMode === "distance" && pts.length >= 2) {
      ds.entities.add({
        polyline: {
          positions: Cesium.Cartesian3.fromDegreesArrayHeights(
            pts.flatMap((p) => [p.lng, p.lat, p.h + 3]),
          ),
          width: 3,
          material: Cesium.Color.fromCssColorString("#8b95ff"),
        },
      });
    }
  }, [pts, measureMode, status]);

  // ── Search pin ───────────────────────────────────────────────────────────
  useEffect(() => {
    const Cesium = cesiumRef.current;
    const ds = pinDSRef.current;
    if (status !== "ready" || !Cesium || !ds) return;
    ds.entities.removeAll();
    if (!searchPin) return;
    ds.entities.add({
      position: Cesium.Cartesian3.fromDegrees(searchPin.lng, searchPin.lat, 5),
      point: {
        pixelSize: 11,
        color: Cesium.Color.fromCssColorString("#5e6ad2"),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
      },
    });
  }, [searchPin, status]);

  // ── Fly to search result ─────────────────────────────────────────────────
  useEffect(() => {
    const Cesium = cesiumRef.current;
    const viewer = viewerRef.current;
    if (status !== "ready" || !Cesium || !viewer || !flyTarget) return;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(flyTarget.lng, flyTarget.lat, 650),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(-40), roll: 0 },
      duration: 1.2,
    });
  }, [flyTarget, status]);

  // ── Quality: persist + live-apply to tileset ─────────────────────────────
  useEffect(() => {
    qualityRef.current = quality;
    try {
      localStorage.setItem(QUALITY_KEY, quality);
    } catch {
      /* ignore */
    }
    const tileset = tilesetRef.current;
    if (tileset) {
      tileset.maximumScreenSpaceError = PRESETS[quality].sse;
      tileset.maximumMemoryUsage = PRESETS[quality].mem;
    }
  }, [quality]);

  // ── Buildings visibility ─────────────────────────────────────────────────
  useEffect(() => {
    if (tilesetRef.current) tilesetRef.current.show = showBuildings;
  }, [showBuildings, status]);

  // ── RFZ airspace overlay (LandsD eSUA via backend) ───────────────────────
  useEffect(() => {
    if (status !== "ready") return;
    const Cesium = cesiumRef.current;
    const viewer = viewerRef.current;
    if (!Cesium || !viewer) return;
    if (!showRfz) {
      if (rfzDSRef.current) {
        viewer.dataSources.remove(rfzDSRef.current, true);
        rfzDSRef.current = null;
      }
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        let south = 22.18, west = 113.9, north = 22.5, east = 114.4;
        if (waypoints.length >= 2) {
          const lats = waypoints.map((w) => w.latitude);
          const lngs = waypoints.map((w) => w.longitude);
          south = Math.min(...lats) - 0.01;
          north = Math.max(...lats) + 0.01;
          west = Math.min(...lngs) - 0.01;
          east = Math.max(...lngs) + 0.01;
        }
        const resp = await fetch(
          `/api/airspace/zones?south=${south}&west=${west}&north=${north}&east=${east}&providers=cad`,
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          zones?: { geometry?: unknown; severity?: string }[];
        };
        if (cancelled) return;
        const fc = {
          type: "FeatureCollection",
          features: (data.zones ?? [])
            .filter((z) => z.geometry)
            .map((z) => ({
              type: "Feature",
              properties: { severity: z.severity ?? "restricted" },
              geometry: z.geometry,
            })),
        };
        if (fc.features.length === 0) return;
        const ds = await Cesium.GeoJsonDataSource.load(fc, { clampToGround: false });
        if (cancelled) return;
        for (const e of ds.entities.values) {
          if (e.polygon) {
            const prohibited = e.properties?.severity?.getValue() === "prohibited";
            const color = Cesium.Color.fromCssColorString(
              prohibited ? "#ef4444" : "#f59e0b",
            );
            e.polygon.material = color.withAlpha(0.18);
            e.polygon.outline = true;
            e.polygon.outlineColor = color;
            e.polygon.outlineWidth = 1;
          }
        }
        if (rfzDSRef.current) viewer.dataSources.remove(rfzDSRef.current, true);
        rfzDSRef.current = ds;
        viewer.dataSources.add(ds);
      } catch {
        /* airspace overlay is best-effort */
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [showRfz, waypoints, status]);

  // ── Measure readout + handlers ───────────────────────────────────────────
  const toggleMeasure = (m: MeasureMode) => {
    setPts([]);
    setElevM(null);
    setMeasureMode((cur) => (cur === m ? null : m));
  };
  const pt2: [number, number][] = pts.map((p) => [p.lng, p.lat]);
  const dist = measureMode === "distance" ? pathLengthM(pt2) : 0;
  const area = measureMode === "area" ? polygonAreaM2(pt2) : 0;
  void haversineM;

  return (
    <div
      className={`absolute inset-0 z-[5] bg-[#0b1220] ${
        measureMode || isAddingWaypoint || isAddingPoi ? "cursor-crosshair" : ""
      }`}
    >
      {status === "not-configured" && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-sm text-center text-xs text-muted-foreground space-y-2">
            <p className="text-sm font-medium text-foreground">3D reference not configured</p>
            <p>
              Set <code>OPEN3DHK_KEY</code> in the server <code>.env</code> to enable the
              LandsD 3D Visualisation Map (non-textured models).
            </p>
          </div>
        </div>
      )}
      {status.startsWith("error") && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-md text-xs text-red-400 break-all">{status}</div>
        </div>
      )}
      {status === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
          Loading LandsD non-textured 3D map…
        </div>
      )}
      <div
        ref={containerRef}
        className={`absolute inset-0 ${status === "ready" ? "" : "hidden"}`}
      />

      {status === "ready" && (
        <>
          {/* Top-right: compact editing + 3D layers + quality card */}
          <div className="absolute top-4 right-4 z-20 flex flex-col gap-1.5 items-end">
            <div className="rounded-lg bg-[#0b0c0e]/95 border border-white/10 shadow-xl shadow-black/40 backdrop-blur p-1.5 space-y-1 text-xs text-foreground">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => {
                    const st = useMissionStore.getState();
                    const next = !st.isAddingWaypoint;
                    st.setIsAddingPoi(false);
                    st.setIsAddingWaypoint(next);
                    if (next) setMeasureMode(null);
                  }}
                  title="Click the 3D map to add waypoints (W)"
                  className={`flex items-center gap-1 h-7 px-2 rounded-md border transition-colors ${isAddingWaypoint ? activeCls : idleCls}`}
                >
                  <MousePointerClick className="h-3.5 w-3.5" /> WP
                </button>
                <button
                  onClick={() => {
                    const st = useMissionStore.getState();
                    const next = !st.isAddingPoi;
                    st.setIsAddingWaypoint(false);
                    st.setIsAddingPoi(next);
                    if (next) setMeasureMode(null);
                  }}
                  title="Click the 3D map to add a POI (P)"
                  className={`flex items-center gap-1 h-7 px-2 rounded-md border transition-colors ${isAddingPoi ? activeCls : idleCls}`}
                >
                  <Target className="h-3.5 w-3.5" /> POI
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowBuildings((v) => !v)}
                  title="Toggle LandsD 3D building models"
                  className={`flex items-center gap-1 h-6 px-1.5 rounded-md transition-colors ${showBuildings ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5"}`}
                >
                  <Building2 className="h-3 w-3" /> Bldgs
                </button>
                <button
                  onClick={() => setShowRfz((v) => !v)}
                  title="Toggle eSUA restricted flying zones (LandsD CAD)"
                  className={`flex items-center gap-1 h-6 px-1.5 rounded-md transition-colors ${showRfz ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5"}`}
                >
                  <ShieldAlert className="h-3 w-3" /> RFZ
                </button>
              </div>
              <div className="flex items-center gap-0.5 pt-1 border-t border-white/10">
                <span className="px-1 text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                  3D
                </span>
                {(Object.keys(PRESETS) as Quality[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => setQuality(k)}
                    title={`Quality: screen-space error ${PRESETS[k].sse}, tile cache ${PRESETS[k].mem} MB`}
                    className={`h-6 px-1.5 rounded-md text-[10px] transition-colors ${quality === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5"}`}
                  >
                    {PRESETS[k].label}
                  </button>
                ))}
              </div>
            </div>
            {(isAddingWaypoint || isAddingPoi) && (
              <div className="rounded-md bg-[#0b0c0e]/95 border border-white/10 px-2.5 py-1.5 text-[10px] text-muted-foreground backdrop-blur max-w-[220px]">
                Click the 3D map to place {isAddingPoi ? "a POI" : "waypoints"}
              </div>
            )}
          </div>

          {/* Bottom-right: measure tools */}
          <div className="absolute bottom-9 right-4 z-20 rounded-lg bg-[#0b0c0e]/95 border border-white/10 shadow-xl shadow-black/40 backdrop-blur text-xs text-foreground">
            <div className="flex items-center gap-0.5 p-1">
              <span className="px-2 text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                Measure
              </span>
              <button
                onClick={() => toggleMeasure("distance")}
                title="Measure distance on the 3D map"
                aria-label="Measure distance"
                className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${measureMode === "distance" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-white/5"}`}
              >
                <Ruler className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => toggleMeasure("area")}
                title="Measure area on the 3D map"
                aria-label="Measure area"
                className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${measureMode === "area" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-white/5"}`}
              >
                <Pentagon className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => toggleMeasure("elevation")}
                title="Check terrain elevation (HK DTM)"
                aria-label="Check terrain elevation"
                className={`h-7 w-7 flex items-center justify-center rounded-md transition-colors ${measureMode === "elevation" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-white/5"}`}
              >
                <Mountain className="h-3.5 w-3.5" />
              </button>
              {measureMode && (
                <button
                  onClick={() => {
                    setPts([]);
                    setElevM(null);
                  }}
                  title="Clear measurement"
                  aria-label="Clear measurement"
                  className="h-7 w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-white/5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {measureMode === "distance" && (
              <div className="px-3 pb-2 -mt-0.5 text-[11px] text-muted-foreground">
                {pts.length === 0
                  ? "Click points on the 3D map"
                  : `${fmtDist(dist)} · ${pts.length} pt${pts.length > 1 ? "s" : ""}`}
              </div>
            )}
            {measureMode === "area" && (
              <div className="px-3 pb-2 -mt-0.5 text-[11px] text-muted-foreground">
                {pts.length < 3
                  ? "Click at least 3 points"
                  : `${area >= 10000 ? `${(area / 10000).toFixed(2)} ha · ` : ""}${Math.round(area).toLocaleString()} m²`}
              </div>
            )}
            {measureMode === "elevation" && (
              <div className="px-3 pb-2 -mt-0.5 text-[11px] text-muted-foreground">
                {busy
                  ? "Reading HK DTM…"
                  : pts.length === 0
                    ? "Click a point on the 3D map"
                    : elevM == null
                      ? "No HK DTM coverage here"
                      : `Terrain elevation: ${elevM.toFixed(1)} m`}
              </div>
            )}
          </div>

          <div className="absolute bottom-1 left-2 z-10 text-[10px] text-white/50 pointer-events-none">
            3D reference: LandsD 3D Visualisation Map · non-textured models (Open3Dhk) · route clamped · {PRESETS[quality].label}
          </div>
        </>
      )}
    </div>
  );
}
