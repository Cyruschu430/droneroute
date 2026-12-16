import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { Source, Layer, useMap } from "react-map-gl/maplibre";
import { useMissionStore } from "@/store/missionStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TemplatePreview } from "./TemplatePreview";
import { GuidedPanel } from "./GuidedPanel";
import type { CorridorParams } from "@/lib/templates";
import {
  generateCorridor,
  pathLength,
  DEFAULT_CORRIDOR_PARAMS,
} from "@/lib/templates";

const MIN_PATH_LENGTH_M = 10;

/** Draw a centreline on the map, then generate parallel corridor passes. */
export function CorridorDrawHandler() {
  const templateMode = useMissionStore((s) => s.templateMode);
  const setTemplateMode = useMissionStore((s) => s.setTemplateMode);
  const appendWaypoints = useMissionStore((s) => s.appendWaypoints);
  const { current: map } = useMap();

  const [rawPath, setRawPath] = useState<[number, number][]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [params, setParams] = useState<CorridorParams | null>(null);

  const drawingRef = useRef(false);
  const pathRef = useRef<[number, number][]>([]);
  const lastPointTime = useRef(0);

  const resetState = useCallback(() => {
    drawingRef.current = false;
    pathRef.current = [];
    lastPointTime.current = 0;
    setRawPath([]);
    setConfirmed(false);
    setParams(null);
  }, []);

  useEffect(() => {
    resetState();
  }, [templateMode, resetState]);

  useEffect(() => {
    if (!map || templateMode !== "corridor") return;

    const onMouseDown = (e: any) => {
      if (confirmed) return;
      e.preventDefault();
      map.getMap().dragPan.disable();
      const pos: [number, number] = [e.lngLat.lat, e.lngLat.lng];
      drawingRef.current = true;
      pathRef.current = [pos];
      lastPointTime.current = Date.now();
      setRawPath([pos]);
    };

    const onMouseMove = (e: any) => {
      if (!drawingRef.current) return;
      const now = Date.now();
      if (now - lastPointTime.current < 16) return;
      lastPointTime.current = now;
      const pos: [number, number] = [e.lngLat.lat, e.lngLat.lng];
      pathRef.current = [...pathRef.current, pos];
      setRawPath([...pathRef.current]);
    };

    const onMouseUp = (e: any) => {
      if (!drawingRef.current) return;
      map.getMap().dragPan.enable();
      drawingRef.current = false;
      const finalPos: [number, number] = [e.lngLat.lat, e.lngLat.lng];
      const finalPath = [...pathRef.current, finalPos];
      pathRef.current = finalPath;
      setRawPath(finalPath);
      if (pathLength(finalPath) < MIN_PATH_LENGTH_M) {
        resetState();
        return;
      }
      setParams({ ...DEFAULT_CORRIDOR_PARAMS, path: finalPath });
      setConfirmed(true);
    };

    map.on("mousedown", onMouseDown);
    map.on("mousemove", onMouseMove);
    map.on("mouseup", onMouseUp);
    return () => {
      map.off("mousedown", onMouseDown);
      map.off("mousemove", onMouseMove);
      map.off("mouseup", onMouseUp);
      map.getMap().dragPan.enable();
    };
  }, [map, templateMode, confirmed, resetState]);

  const preview = useMemo(
    () => (params ? generateCorridor(params) : null),
    [params],
  );

  const rawPathGeojson = useMemo(() => {
    if (rawPath.length < 2) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: rawPath.map(([lat, lng]) => [lng, lat]),
      },
    };
  }, [rawPath]);

  if (templateMode !== "corridor") return null;

  const handleApply = () => {
    if (preview) appendWaypoints(preview.waypoints, preview.pois);
    resetState();
  };
  const handleCancel = () => {
    resetState();
    setTemplateMode(null);
  };

  return (
    <>
      {rawPathGeojson && (
        <Source id="corridor-raw-path" type="geojson" data={rawPathGeojson}>
          <Layer
            id="corridor-raw-path-layer"
            type="line"
            paint={{
              "line-color": "#22d3ee",
              "line-width": confirmed ? 2 : 3,
              "line-opacity": confirmed ? 0.25 : 0.8,
            }}
          />
        </Source>
      )}
      {confirmed && preview && <TemplatePreview result={preview} />}
      {confirmed && params && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[320px] rounded-md border border-cyan-500/40 bg-background/95 backdrop-blur p-3 space-y-2 shadow-lg">
          <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
            Corridor survey
          </div>
          <GuidedPanel
            kind="corridor"
            corridorParams={params}
            onCorridorChange={setParams}
          />
          <p className="text-[10px] text-muted-foreground">
            Parallel passes follow the drawn centreline. Altitude, width and
            line spacing control coverage.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-[10px]">Altitude AGL (m)</Label>
              <Input
                type="number"
                min={5}
                max={120}
                className="h-7 text-xs"
                value={params.altitude}
                onChange={(e) =>
                  setParams({
                    ...params,
                    altitude: Number(e.target.value) || 0,
                  })
                }
              />
            </div>
            <div>
              <Label className="text-[10px]">Corridor width (m)</Label>
              <Input
                type="number"
                min={5}
                className="h-7 text-xs"
                value={params.widthM}
                onChange={(e) =>
                  setParams({ ...params, widthM: Number(e.target.value) || 1 })
                }
              />
            </div>
            <div>
              <Label className="text-[10px]">Line spacing (m)</Label>
              <Input
                type="number"
                min={2}
                className="h-7 text-xs"
                value={params.lineSpacingM}
                onChange={(e) =>
                  setParams({
                    ...params,
                    lineSpacingM: Number(e.target.value) || 2,
                  })
                }
              />
            </div>
            <label className="flex items-end gap-1.5 text-[10px] pb-1">
              <input
                type="checkbox"
                checked={params.addPhotos}
                onChange={(e) =>
                  setParams({ ...params, addPhotos: e.target.checked })
                }
              />
              Photo trigger
            </label>
          </div>
          <div className="text-[10px] text-muted-foreground">
            {preview?.waypoints.length ?? 0} waypoints ·{" "}
            {Math.max(2, Math.floor(params.widthM / Math.max(2, params.lineSpacingM)) + 1)} passes
          </div>
          <div className="flex gap-2">
            <Button size="sm" className="flex-1 h-7 text-xs" onClick={handleApply}>
              Apply
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="flex-1 h-7 text-xs"
              onClick={handleCancel}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
