import { useMemo, useState } from "react";
import { useMissionStore } from "@/store/missionStore";
import {
  SENSORS,
  defaultSensorForDrone,
  computeOverlap,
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
  const sensor = SENSORS.find((s) => s.id === sensorId) ?? SENSORS[0];
  const result = useMemo(
    () => computeOverlap(waypoints, sensor, intervalM),
    [waypoints, sensor, intervalM],
  );

  return (
    <div className="p-2 space-y-2 text-[10px]">
      <div className="grid grid-cols-2 gap-1.5">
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
      </div>

      {!result ? (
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
