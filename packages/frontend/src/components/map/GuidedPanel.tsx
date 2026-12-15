import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useMissionStore } from "@/store/missionStore";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  DELIVERABLES,
  SENSORS,
  defaultSensorForDrone,
  deliverableFor,
  planGrid,
  build3dgsOrbit,
  type Deliverable,
  type SensorSpec,
} from "@/lib/hkPlanner";
import type { OrbitParams, GridParams } from "@/lib/templates";

/**
 * Deliverable-driven planning helper rendered inside the template config
 * panels. Suggests altitude / line spacing / speed / gimbal from the chosen
 * deliverable + camera sensor; the pilot still has the final say.
 */
export function GuidedPanel({
  kind,
  gridParams,
  orbitParams,
  onGridChange,
  onOrbitChange,
  onCancel,
}: {
  kind: "grid" | "orbit" | "facade" | "pencil";
  gridParams?: GridParams | null;
  orbitParams?: OrbitParams | null;
  onGridChange?: (p: GridParams) => void;
  onOrbitChange?: (p: OrbitParams) => void;
  onCancel?: () => void;
}) {
  const config = useMissionStore((s) => s.config);
  const appendWaypoints = useMissionStore((s) => s.appendWaypoints);
  const setConfig = useMissionStore((s) => s.setConfig);

  const options = DELIVERABLES.filter((d) => d.forTemplate === kind);
  const [deliverableId, setDeliverableId] = useState<Deliverable>(
    kind === "grid" ? "ortho" : "3dgs",
  );
  const preset = deliverableFor(deliverableId);
  const compatible = preset.forTemplate === kind ? preset : options[0];

  const defaultSensor = defaultSensorForDrone(
    config.droneEnumValue,
    config.droneSubEnumValue,
  );
  const [sensorId, setSensorId] = useState<string>(defaultSensor?.id ?? SENSORS[0].id);
  const [custom, setCustom] = useState({ sensorWmm: 17.3, sensorHmm: 13.0, focalMm: 12.29, pxW: 5280, pxH: 3956 });
  const sensor: SensorSpec =
    sensorId === "custom"
      ? { id: "custom", label: "Custom sensor", ...custom }
      : (SENSORS.find((s) => s.id === sensorId) ?? SENSORS[0]);

  const [altitude, setAltitude] = useState(kind === "grid" ? (gridParams?.altitude ?? 80) : (orbitParams?.altitude ?? 30));
  const [fwdPct, setFwdPct] = useState(Math.round(compatible.forwardOverlap * 100));
  const [sidePct, setSidePct] = useState(Math.round(compatible.sideOverlap * 100));
  const [points, setPoints] = useState(12);

  const plan = useMemo(
    () =>
      planGrid(sensor, altitude, {
        ...compatible,
        forwardOverlap: fwdPct / 100,
        sideOverlap: sidePct / 100,
      }),
    [sensor, altitude, compatible, fwdPct, sidePct],
  );

  const pickDeliverable = (id: Deliverable) => {
    setDeliverableId(id);
    const p = deliverableFor(id);
    setFwdPct(Math.round(p.forwardOverlap * 100));
    setSidePct(Math.round(p.sideOverlap * 100));
  };

  const rememberPlan = () => {
    try {
      localStorage.setItem("hk_photo_interval_m", String(plan.alongSpacingM.toFixed(2)));
      localStorage.setItem("hk_trigger", compatible.trigger);
      localStorage.setItem("hk_plan_notes", JSON.stringify(compatible.notes));
    } catch {
      /* storage unavailable — fine */
    }
  };

  const applyGrid = () => {
    if (!gridParams || !onGridChange) return;
    rememberPlan();
    onGridChange({
      ...gridParams,
      altitude,
      spacingM: Math.max(3, Math.round(plan.lineSpacingM * 10) / 10),
      addPhotos: true,
      crosshatch: compatible.id === "mesh",
    });
    setConfig({ autoFlightSpeed: preset.speedMs });
    toast.success(
      `${compatible.label}: ${altitude} m, ${plan.lineSpacingM.toFixed(1)} m line spacing, GSD ${plan.gsdCmPx.toFixed(2)} cm/px`,
    );
  };

  const make3dgs = () => {
    if (!orbitParams) return;
    rememberPlan();
    const { waypoints, pois } = build3dgsOrbit({
      center: orbitParams.center,
      radiusM: orbitParams.radiusM,
      altitudeM: altitude,
      pointsPerRing: points,
      gimbalPitch: preset.gimbalPitch,
      speedMs: preset.speedMs,
      clockwise: orbitParams.clockwise,
    });
    appendWaypoints(waypoints, pois);
    setConfig({ autoFlightSpeed: preset.speedMs });
    toast.success(`3DGS rings added: ${waypoints.length} waypoints at ${preset.speedMs} m/s`);
    onCancel?.();
  };

  const applyOrbit = () => {
    if (!orbitParams || !onOrbitChange) return;
    rememberPlan();
    onOrbitChange({ ...orbitParams, altitude, numPoints: points });
    setConfig({ autoFlightSpeed: preset.speedMs });
  };

  if (options.length === 0) return null;

  return (
    <div className="mb-3 rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
          Hong Kong deliverable planner
        </span>
        <Badge variant="secondary" className="text-[10px]">
          {sensorId === "custom" ? "custom" : "sensor"}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-[10px]">Deliverable</Label>
          <select
            className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
            value={compatible.id}
            onChange={(e) => pickDeliverable(e.target.value as Deliverable)}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label className="text-[10px]">Camera sensor</Label>
          <select
            className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
            value={sensorId}
            onChange={(e) => setSensorId(e.target.value)}
          >
            {SENSORS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
            <option value="custom">Custom sensor…</option>
          </select>
        </div>
      </div>

      {sensorId === "custom" && (
        <div className="grid grid-cols-5 gap-1">
          {(
            [
              ["sensorWmm", "W mm"],
              ["sensorHmm", "H mm"],
              ["focalMm", "f mm"],
              ["pxW", "px W"],
              ["pxH", "px H"],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <Label className="text-[9px]">{label}</Label>
              <input
                type="number"
                step="any"
                className="w-full h-6 text-[11px] rounded border border-border bg-background px-1"
                value={custom[k]}
                onChange={(e) =>
                  setCustom((c) => ({ ...c, [k]: Number(e.target.value) || 0 }))
                }
              />
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        <div>
          <Label className="text-[10px]">Altitude AGL (m)</Label>
          <input
            type="number"
            min={5}
            className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
            value={altitude}
            onChange={(e) => setAltitude(Number(e.target.value) || 0)}
          />
        </div>
        {kind === "grid" ? (
          <>
            <div>
              <Label className="text-[10px]">Forward overlap %</Label>
              <input
                type="number"
                min={30}
                max={95}
                className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
                value={fwdPct}
                onChange={(e) => setFwdPct(Number(e.target.value) || 0)}
              />
            </div>
            <div>
              <Label className="text-[10px]">Side overlap %</Label>
              <input
                type="number"
                min={20}
                max={95}
                className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
                value={sidePct}
                onChange={(e) => setSidePct(Number(e.target.value) || 0)}
              />
            </div>
          </>
        ) : (
          <div>
            <Label className="text-[10px]">Points / ring</Label>
            <input
              type="number"
              min={3}
              max={36}
              className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
              value={points}
              onChange={(e) => setPoints(Number(e.target.value) || 12)}
            />
          </div>
        )}
      </div>

      <div className="text-[10px] text-muted-foreground grid grid-cols-2 gap-x-2 gap-y-0.5">
        <span>GSD: <b className="text-foreground">{plan.gsdCmPx.toFixed(2)} cm/px</b></span>
        <span>Footprint: <b className="text-foreground">{plan.footprintWM.toFixed(0)}×{plan.footprintHM.toFixed(0)} m</b></span>
        <span>Line spacing: <b className="text-foreground">{plan.lineSpacingM.toFixed(1)} m</b></span>
        <span>Along spacing: <b className="text-foreground">{plan.alongSpacingM.toFixed(1)} m</b></span>
        <span>Speed: <b className="text-foreground">{preset.speedMs} m/s</b></span>
        <span>Frame every: <b className="text-foreground">{plan.frameIntervalS.toFixed(2)} s</b></span>
        <span className="col-span-2">
          Gimbal: <b className="text-foreground">{compatible.gimbalPitch}°</b> · Trigger: <b className="text-foreground">{compatible.trigger}</b>
        </span>
      </div>

      <ul className="text-[10px] text-muted-foreground list-disc pl-4 space-y-0.5">
        {compatible.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>

      {kind === "grid" && (
        <Button size="sm" variant="outline" onClick={applyGrid} className="w-full h-7 text-xs">
          Use these values (altitude, spacing{compatible.id === "mesh" ? ", crosshatch" : ""})
        </Button>
      )}
      {kind === "orbit" && compatible.id === "3dgs" && (
        <Button size="sm" variant="outline" onClick={make3dgs} disabled={!orbitParams} className="w-full h-7 text-xs">
          Create 3DGS rings (2 rings × {points} waypoints)
        </Button>
      )}
      {kind === "orbit" && compatible.id !== "3dgs" && (
        <Button size="sm" variant="outline" onClick={applyOrbit} disabled={!orbitParams} className="w-full h-7 text-xs">
          Use these values (altitude, points, speed)
        </Button>
      )}
    </div>
  );
}
