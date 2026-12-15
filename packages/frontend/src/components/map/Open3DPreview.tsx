import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useConfigStore } from "@/store/configStore";
import { useMissionStore } from "@/store/missionStore";

declare global {
  interface Window {
    // Cesium is loaded on demand from the CDN
    Cesium?: any;
    CESIUM_BASE_URL?: string;
  }
}

const CESIUM_VERSION = "1.116";
const CESIUM_BASE = `https://cesium.com/downloads/cesiumjs/releases/${CESIUM_VERSION}/Build/Cesium/`;

function loadCesium(): Promise<any> {
  // Cesium needs its base URL for the worker/asset scripts.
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
 * Open3Dhk 3D reference preview: streams the LandsD 3D Visualisation Map
 * tileset with the mission route drawn on top. Needs the 3D Tiles URL from
 * the Open3Dhk API portal in OPEN3DHK_TILESET_URL (server .env).
 */
export function Open3DPreview({ onClose }: { onClose: () => void }) {
  const tilesetUrl = useConfigStore((s) => s.open3dhkTilesetUrl);
  const waypoints = useMissionStore((s) => s.waypoints);
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<string>("loading");

  useEffect(() => {
    if (!tilesetUrl) {
      setStatus("not-configured");
      return;
    }
    let viewer: any = null;
    let cancelled = false;
    (async () => {
      try {
        const Cesium = await loadCesium();
        if (cancelled || !containerRef.current) return;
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
        const tileset = await Cesium.Cesium3DTileset.fromUrl(tilesetUrl, {
          maximumScreenSpaceError: 24,
        });
        if (cancelled) return;
        viewer.scene.primitives.add(tileset);

        if (waypoints.length >= 2) {
          const coords: number[] = [];
          for (const wp of waypoints) {
            coords.push(wp.longitude, wp.latitude, wp.height);
          }
          viewer.entities.add({
            polyline: {
              positions: Cesium.Cartesian3.fromDegreesArrayHeights(coords),
              width: 3,
              material: Cesium.Color.CYAN,
            },
          });
          viewer.zoomTo(viewer.entities).catch(() => undefined);
        } else {
          // Explicit HK framing (zoomTo(tileset) can pend while tiles stream).
          viewer.camera.setView({
            destination: Cesium.Cartesian3.fromDegrees(114.17, 22.32, 4000),
            orientation: { heading: 0, pitch: Cesium.Math.toRadians(-55), roll: 0 },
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
        viewer?.destroy();
      } catch {
        /* ignore */
      }
    };
  }, [tilesetUrl, waypoints]);

  return (
    <div className="fixed inset-0 z-[2000] bg-black/80 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-lg shadow-2xl w-full max-w-4xl h-[70vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-3 py-2 border-b border-border">
          <div className="text-xs font-semibold">
            Open3Dhk 3D reference{" "}
            <span className="text-muted-foreground font-normal">
              (LandsD 3D Visualisation Map + route)
            </span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {status === "not-configured" && (
          <div className="flex-1 p-4 text-xs text-muted-foreground space-y-2">
            <p>
              Set <code>OPEN3DHK_TILESET_URL</code> in the server <code>.env</code> to the 3D
              Tiles URL from your Open3Dhk API key (3D Visualisation Map API →
              <code>tileset.json</code>) and reload.
            </p>
            <p>
              The Open3Dhk APIs are Cesium 3D Tiles, so they render here as a 3D reference
              scene rather than a 2D basemap.
            </p>
          </div>
        )}
        {status.startsWith("error") && (
          <div className="flex-1 p-4 text-xs text-red-400 break-all">{status}</div>
        )}
        <div ref={containerRef} className={`flex-1 ${status === "loading" ? "hidden" : ""}`} />
        {status === "loading" && (
          <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground">
            Loading 3D tileset…
          </div>
        )}
      </div>
    </div>
  );
}
