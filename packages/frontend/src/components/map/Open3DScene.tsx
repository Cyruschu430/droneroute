import { useEffect, useRef, useState } from "react";
import { useConfigStore } from "@/store/configStore";
import { useMissionStore } from "@/store/missionStore";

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

/**
 * 3D mode of the main map: LandsD 3D Visualisation Map — non-textured models
 * (Open3Dhk `t_bi_f1` buildings + `t_t_f1` terrain, proxied through
 * /api/open3d-nt/*) for lighter rendering, with the mission route on top.
 */
export function Open3DScene() {
  const tilesetUrl = useConfigStore((s) => s.open3dTilesetUrl);
  const terrainUrl = useConfigStore((s) => s.open3dTerrainUrl);
  const waypoints = useMissionStore((s) => s.waypoints);
  const pois = useMissionStore((s) => s.pois);
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<string>("loading");

  useEffect(() => {
    if (!tilesetUrl) {
      setStatus("not-configured");
      return;
    }
    let viewer: any = null;
    let cancelled = false;
    setStatus("loading");
    (async () => {
      try {
        const Cesium = await loadCesium();
        if (cancelled || !containerRef.current) return;
        if (viewer && !viewer.isDestroyed()) viewer.destroy();
        viewer = new Cesium.Viewer(containerRef.current, {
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
        viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0b1220");
        viewer.scene.skyAtmosphere.show = false;
        // ponytail: non-textured terrain branch is 160M+ vertices, far heavier
        // than the buildings branch — load buildings only, coarse refinement
        // (SSE 64) and a 256 MB tile cache cap so streaming stays light.
        const tileset = await Cesium.Cesium3DTileset.fromUrl(tilesetUrl, {
          maximumScreenSpaceError: 64,
          maximumMemoryUsage: 256,
        });
        const terrain = null;
        if (cancelled) return;
        // Non-textured tiles: flat pale material so the white model reads on the dark globe
        try {
          tileset.style = new Cesium.Cesium3DTileStyle({
            color: "color('#c9ced8', 0.95)",
          });
        } catch {
          /* styling optional */
        }
        viewer.scene.primitives.add(tileset);
        if (terrain) viewer.scene.primitives.add(terrain);

        // Route clamped to the 3D terrain / mesh, plus waypoint points and POIs
        if (waypoints.length >= 2) {
          viewer.entities.add({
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
          viewer.entities.add({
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
          viewer.entities.add({
            position: Cesium.Cartesian3.fromDegrees(p.longitude, p.latitude, p.height ?? 20),
            point: {
              pixelSize: 8,
              color: Cesium.Color.fromCssColorString("#22c55e"),
              outlineColor: Cesium.Color.WHITE,
              outlineWidth: 1,
            },
          });
        }

        // Frame the mission, or Kowloon / Victoria Harbour when empty
        if (waypoints.length >= 2) {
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
        } else {
          viewer.camera.setView({
            destination: Cesium.Cartesian3.fromDegrees(114.17, 22.32, 4000),
            orientation: { heading: 0, pitch: Cesium.Math.toRadians(-50), roll: 0 },
          });
        }
        setStatus("ready");
      } catch (e) {
        if (!cancelled) setStatus(`error: ${(e as Error).message}`);
      }
    })();
    return () => {
      cancelled = true;
      try {
        if (viewer && !viewer.isDestroyed()) viewer.destroy();
      } catch {
        /* ignore */
      }
    };
  }, [tilesetUrl, terrainUrl, waypoints, pois]);

  return (
    <div className="absolute inset-0 z-[5] bg-[#0b1220]">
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
      <div ref={containerRef} className={`absolute inset-0 ${status === "ready" ? "" : "hidden"}`} />
      {status === "ready" && (
        <div className="absolute bottom-1 left-2 z-10 text-[10px] text-white/50 pointer-events-none">
          3D reference: LandsD 3D Visualisation Map · non-textured models (Open3Dhk) · route clamped
        </div>
      )}
    </div>
  );
}
