import { useEffect, useMemo, useState } from "react";
import { sampleTerrain } from "@/lib/terrain";
import { useMissionStore } from "@/store/missionStore";
import {
  SENSORS,
  defaultSensorForDrone,
  computeOverlap,
  computeVideoOverlap,
} from "@/lib/hkPlanner";

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function tone(n: number, good: number, ok: number): string {
  if (n >= good) return "text-emerald-400";
  if (n >= ok) return "text-amber-400";
  return "text-red-400";
}

/**
 * Overlap calculation from the actual mission geometry: samples the parallel
 * flight lines to measure the real line spacing and compares it with the
 * camera footprint at the mission altitude.
 */
export function OverlapPanel() {
  const waypoints = useMissionStore((s) => s.waypoints);
  const config = useMissionStore((s) => s.config);
  const defSensor = defaultSensorForDrone(
    config.droneEnumValue,
    config.droneSubEnumValue,
  );
  const [sensorId, setSensorId] = useState<string>(
    defSensor?.id ?? SENSORS[0].id,
  );
  const [intervalM, setIntervalM] = useState<number>(() =>
    Number(localStorage.getItem("hk_photo_interval_m") || "0"),
  );
  const [capture, setCapture] = useState<"photo" | "video" | "video360">(() => {
    const v = localStorage.getItem("hk_capture_mode");
    return v === "video" || v === "video360" ? v : "photo";
  });
  const [extractFps, setExtractFps] = useState<number>(() =>
    Number(localStorage.getItem("hk_video_extract_fps") || "3"),
  );
  const [videoSpeed, setVideoSpeed] = useState<number>(() =>
    Number(localStorage.getItem("hk_video_speed") || config.autoFlightSpeed || 2.8),
  );
  const sensor = SENSORS.find((s) => s.id === sensorId) ?? SENSORS[0];
  // Heights are in the mission height mode; convert them to AGL using the HK
  // DTM so terrain-follow grids (relative-to-take-off heights) get honest
  // footprints and overlap numbers.
  const [aglHeights, setAglHeights] = useState<number[] | null>(null);
  const wpKey = waypoints
    .map((w) => `${w.latitude.toFixed(5)},${w.longitude.toFixed(5)},${w.height}`)
    .join(";");
  useEffect(() => {
    if (waypoints.length === 0) {
      setAglHeights(null);
      return;
    }
    let cancelled = false;
    sampleTerrain(
      waypoints.map((w) => [w.latitude, w.longitude] as [number, number]),
    )
      .then((elevs) => {
        if (cancelled) return;
        const takeoff = elevs.find((v) => v != null) ?? null;
        setAglHeights(
          waypoints.map((w, i) => {
            const g = elevs[i];
            if (g == null) return w.height;
            const mode = config.heightMode;
            if (mode === "aboveGroundLevel") return w.height;
            if (mode === "EGM96") return Math.max(5, w.height - g);
            return Math.max(5, w.height + (takeoff ?? g) - g);
          }),
        );
      })
      .catch(() => {
        if (!cancelled) setAglHeights(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wpKey, config.heightMode]);
  const adjusted = useMemo(
    () =>
      aglHeights
        ? waypoints.map((w, i) => ({ ...w, height: aglHeights[i] ?? w.height }))
        : waypoints,
    [waypoints, aglHeights],
  );
  const result = useMemo(
    () => computeOverlap(adjusted, sensor, intervalM),
    [adjusted, sensor, intervalM],
  );
  const videoResult = useMemo(() => {
    if (capture === "photo") return null;
    const altM = result?.altitudeM;
    if (!altM) return null;
    return computeVideoOverlap({
      sensor,
      altitudeM: altM,
      speedMs: videoSpeed,
      extractFps,
      lineSpacingM: result?.lineSpacingM ?? null,
      capture,
      targetOverlap: 0.8,
    });
  }, [capture, result, sensor, videoSpeed, extractFps]);

  return (
    <div className="p-2 space-y-2 text-[10px]">
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="text-muted-foreground">Capture mode</label>
          <select
            className="w-full h-7 text-[11px] rounded border border-border bg-background px-1.5"
            value={capture}
            onChange={(e) => {
              const v = e.target.value as "photo" | "video" | "video360";
              setCapture(v);
              try {
                localStorage.setItem("hk_capture_mode", v);
              } catch {
                /* ignore */
              }
            }}
          >
            <option value="photo">Stills (distance/time trigger)</option>
            <option value="video">Video → 3DGS (wide-angle)</option>
            <option value="video360">360° video → 3DGS</option>
          </select>
        </div>
        {capture !== "photo" ? (
          <>
            <div className="grid grid-cols-2 gap-1">
              <div>
                <label className="text-muted-foreground">Speed m/s</label>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  className="w-full h-7 text-[11px] rounded border border-border bg-background px-1"
                  value={videoSpeed}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setVideoSpeed(v);
                    try {
                      localStorage.setItem("hk_video_speed", String(v));
                    } catch {
                      /* ignore */
                    }
                  }}
                />
              </div>
              <div>
                <label className="text-muted-foreground">Extract fps</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  className="w-full h-7 text-[11px] rounded border border-border bg-background px-1"
                  value={extractFps}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 1;
                    setExtractFps(v);
                    try {
                      localStorage.setItem("hk_video_extract_fps", String(v));
                    } catch {
                      /* ignore */
                    }
                  }}
                />
              </div>
            </div>
          </>
        ) : (
        <div>
          <label className="text-muted-foreground">Sensor</label>
          <select
            className="w-full h-7 text-[11px] rounded border border-border bg-background px-1.5"
            value={sensorId}
            onChange={(e) => setSensorId(e.target.value)}
          >
            {SENSORS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        )}
        {capture === "photo" && (
        <div>
          <label className="text-muted-foreground">Photo interval (m)</label>
          <input
            type="number"
            step="any"
            min={1}
            className="w-full h-7 text-[11px] rounded border border-border bg-background px-1.5"
            value={intervalM || ""}
            placeholder="from planner"
            onChange={(e) => {
              const v = Number(e.target.value) || 0;
              setIntervalM(v);
              try {
                if (v > 0) localStorage.setItem("hk_photo_interval_m", String(v));
              } catch {
                /* ignore */
              }
            }}
          />
        </div>
        )}
      </div>

      {capture !== "photo" ? (
        !videoResult ? (
          <p className="text-muted-foreground">
            Add waypoints with a positive altitude to calculate video overlap.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              <span>
                Frame spacing:{" "}
                <b className="text-foreground">{videoResult.frameSpacingM.toFixed(2)} m</b>
              </span>
              <span>
                Footprint:{" "}
                <b className="text-foreground">
                  {videoResult.footprintAcrossM.toFixed(1)}×{videoResult.footprintAlongM.toFixed(1)} m
                </b>
              </span>
              <span>
                Forward overlap:{" "}
                <b className={tone(videoResult.forwardOverlap ?? 0, 0.8, 0.6)}>
                  {pct(videoResult.forwardOverlap ?? 0)}
                </b>
              </span>
              <span>
                Side overlap:{" "}
                {videoResult.sideOverlap != null ? (
                  <b className={tone(videoResult.sideOverlap, 0.8, 0.6)}>
                    {pct(videoResult.sideOverlap)}
                  </b>
                ) : (
                  <b className="text-muted-foreground">n/a</b>
                )}
              </span>
              <span>
                Max speed @ 80%:{" "}
                <b className="text-foreground">
                  {videoResult.maxSpeedMs != null ? `${videoResult.maxSpeedMs.toFixed(1)} m/s` : "—"}
                </b>
              </span>
              <span>
                FPS needed:{" "}
                <b className="text-foreground">
                  {videoResult.neededExtractFps != null ? videoResult.neededExtractFps.toFixed(1) : "—"}
                </b>
              </span>
            </div>
            {videoResult.notes.length > 0 && (
              <ul className="text-sky-300 list-disc pl-4 space-y-0.5">
                {videoResult.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            <p className="text-muted-foreground">
              Video capture: frame spacing = speed ÷ extraction fps. 360° lens
              footprint ≈ 2 × altitude.
            </p>
          </>
        )
      ) : !result ? (
        <p className="text-muted-foreground">
          Add at least 2 waypoints with a positive altitude to calculate overlap.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            <span>
              Altitude (median):{" "}
              <b className="text-foreground">{result.altitudeM.toFixed(0)} m</b>
            </span>
            <span>
              GSD:{" "}
              <b className="text-foreground">
                {result.gsdCmPx.toFixed(2)} cm/px
              </b>
            </span>
            <span>
              Footprint:{" "}
              <b className="text-foreground">
                {result.footprintWM.toFixed(1)}×{result.footprintHM.toFixed(1)} m
              </b>
            </span>
            <span>
              Along spacing:{" "}
              <b className="text-foreground">
                {result.alongSpacingM.toFixed(1)} m
              </b>
            </span>
            <span>
              Forward overlap:{" "}
              <b className={tone(result.forwardOverlap ?? 0, 0.7, 0.55)}>
                {pct(result.forwardOverlap ?? 0)}
              </b>
            </span>
            <span>
              Side overlap:{" "}
              {result.sideOverlap != null ? (
                <b className={tone(result.sideOverlap, 0.65, 0.5)}>
                  {pct(result.sideOverlap)}
                </b>
              ) : (
                <b className="text-muted-foreground">n/a</b>
              )}
            </span>
            <span>
              Line spacing:{" "}
              <b className="text-foreground">
                {result.lineSpacingM != null
                  ? `${result.lineSpacingM.toFixed(1)} m`
                  : "—"}
              </b>
            </span>
            <span>
              Lines:{" "}
              <b className="text-foreground">{result.lines || "—"}</b>
            </span>
          </div>
          {result.notes.length > 0 && (
            <ul className="text-amber-400 list-disc pl-4 space-y-0.5">
              {result.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <p className="text-muted-foreground">
            Forward overlap uses the saved photo interval; side overlap uses the
            measured spacing between parallel flight lines.
          </p>
        </>
      )}
    </div>
  );
}
