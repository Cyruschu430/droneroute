import { useMemo, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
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
  computeVideoOverlap,
  type Deliverable,
  type SensorSpec,
} from "@/lib/hkPlanner";
import type { OrbitParams, GridParams, CorridorParams } from "@/lib/templates";
import {
  terrainFollowEnabled,
  setTerrainFollowEnabled,
  applyTerrainFollow,
} from "@/lib/terrain";

/**
 * Deliverable-driven planning helper rendered inside the template config
 * panels. Suggests altitude / line spacing / speed / gimbal from the chosen
 * deliverable + camera sensor; the pilot still has the final say.
 */
export function GuidedPanel({
  kind,
  gridParams,
  orbitParams,
  corridorParams,
  onGridChange,
  onOrbitChange,
  onCorridorChange,
  onCancel,
}: {
  kind: "grid" | "orbit" | "facade" | "pencil" | "corridor";
  gridParams?: GridParams | null;
  orbitParams?: OrbitParams | null;
  corridorParams?: CorridorParams | null;
  onGridChange?: (p: GridParams) => void;
  onOrbitChange?: (p: OrbitParams) => void;
  onCorridorChange?: (p: CorridorParams) => void;
  onCancel?: () => void;
}) {
  const config = useMissionStore((s) => s.config);
  const appendWaypoints = useMissionStore((s) => s.appendWaypoints);
  const setConfig = useMissionStore((s) => s.setConfig);

  const tplKind = kind === "corridor" ? "grid" : kind;
  const options = DELIVERABLES.filter((d) => d.forTemplate === tplKind);
  const [deliverableId, setDeliverableId] = useState<Deliverable>(
    kind === "grid" ? "ortho" : "3dgs",
  );
  const preset = deliverableFor(deliverableId);
  const compatible = preset.forTemplate === tplKind ? preset : options[0];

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

  const [altitude, setAltitude] = useState(
    kind === "grid"
      ? (gridParams?.altitude ?? 80)
      : kind === "corridor"
        ? (corridorParams?.altitude ?? 50)
        : (orbitParams?.altitude ?? 30),
  );
  const [fwdPct, setFwdPct] = useState(Math.round(compatible.forwardOverlap * 100));
  const [sidePct, setSidePct] = useState(Math.round(compatible.sideOverlap * 100));
  const [points, setPoints] = useState(12);
  const [terrainFollow, setTerrainFollow] = useState(terrainFollowEnabled());
  const [extractFps, setExtractFps] = useState(() =>
    Number(localStorage.getItem("hk_video_extract_fps") || "3"),
  );
  const [videoSpeed, setVideoSpeed] = useState(preset.speedMs);
  const [aiText, setAiText] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProposal, setAiProposal] = useState<{
    reply: string;
    deliverable: Deliverable;
    altitudeM: number;
    forwardOverlapPct: number;
    sideOverlapPct: number;
    terrainFollow: boolean;
    engine: string;
  } | null>(null);

  const askAssistant = async () => {
    setAiBusy(true);
    try {
      const res = await api.post<{
        reply: string;
        deliverable: Deliverable;
        altitudeM: number;
        forwardOverlapPct: number;
        sideOverlapPct: number;
        terrainFollow: boolean;
        engine: string;
      }>("/assistant/plan", {
        text: aiText,
        kind,
        sensorLabel: sensor.label,
        altitudeM: altitude,
      });
      setAiProposal(res);
    } catch (e) {
      toast.error(`Assistant unavailable: ${(e as Error).message}`);
    } finally {
      setAiBusy(false);
    }
  };

  const applyProposal = () => {
    if (!aiProposal) return;
    const p = deliverableFor(aiProposal.deliverable);
    if (p.forTemplate === kind) pickDeliverable(aiProposal.deliverable);
    setAltitude(aiProposal.altitudeM);
    setFwdPct(aiProposal.forwardOverlapPct);
    setSidePct(aiProposal.sideOverlapPct);
    setTerrainFollow(aiProposal.terrainFollow);
    setTerrainFollowEnabled(aiProposal.terrainFollow);
    toast.success("AI suggestion applied — review and tune before applying");
  };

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
    setVideoSpeed(p.speedMs);
  };

  const videoPlan =
    compatible.capture !== "photo"
      ? computeVideoOverlap({
          sensor,
          altitudeM: altitude,
          speedMs: videoSpeed,
          extractFps,
          lineSpacingM: kind === "grid" ? plan.lineSpacingM : null,
          capture: compatible.capture,
          targetOverlap: fwdPct / 100,
        })
      : null;

  const rememberPlan = () => {
    try {
      localStorage.setItem("hk_photo_interval_m", String(plan.alongSpacingM.toFixed(2)));
      localStorage.setItem("hk_trigger", compatible.trigger);
      localStorage.setItem("hk_plan_notes", JSON.stringify(compatible.notes));
      localStorage.setItem("hk_capture_mode", compatible.capture);
      if (compatible.capture !== "photo") {
        localStorage.setItem("hk_video_extract_fps", String(extractFps));
        localStorage.setItem("hk_video_speed", String(videoSpeed));
      }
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
      addPhotos: compatible.capture === "photo",
      crosshatch: !!compatible.crosshatch,
    });
    setConfig({ autoFlightSpeed: compatible.capture === "photo" ? preset.speedMs : videoSpeed });
    toast.success(
      `${compatible.label}: ${altitude} m, ${plan.lineSpacingM.toFixed(1)} m line spacing, GSD ${plan.gsdCmPx.toFixed(2)} cm/px`,
    );
  };

  const make3dgs = async () => {
    if (!orbitParams) return;
    rememberPlan();
    const ringSpeed = compatible.capture === "photo" ? preset.speedMs : videoSpeed;
    let { waypoints, pois } = build3dgsOrbit({
      center: orbitParams.center,
      radiusM: orbitParams.radiusM,
      altitudeM: altitude,
      pointsPerRing: points,
      gimbalPitch: preset.gimbalPitch,
      speedMs: ringSpeed,
      clockwise: orbitParams.clockwise,
    });
    if (terrainFollow) {
      waypoints = await applyTerrainFollow(waypoints);
    }
    appendWaypoints(waypoints, pois);
    setConfig({ autoFlightSpeed: ringSpeed });
    toast.success(`3DGS rings added: ${waypoints.length} waypoints at ${ringSpeed} m/s`);
    onCancel?.();
  };

  const applyCorridor = () => {
    if (!corridorParams || !onCorridorChange) return;
    rememberPlan();
    onCorridorChange({
      ...corridorParams,
      altitude,
      lineSpacingM: Math.max(2, Math.round(plan.lineSpacingM * 10) / 10),
    });
    setConfig({ autoFlightSpeed: preset.speedMs });
    toast.success(
      `Corridor: ${altitude} m, line spacing ${plan.lineSpacingM.toFixed(1)} m, GSD ${plan.gsdCmPx.toFixed(2)} cm/px`,
    );
  };

  const applyOrbit = () => {
    if (!orbitParams || !onOrbitChange) return;
    rememberPlan();
    onOrbitChange({ ...orbitParams, altitude, numPoints: points });
    setConfig({ autoFlightSpeed: compatible.capture === "photo" ? preset.speedMs : videoSpeed });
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

      {/* AI assistant (human in the loop: proposes only, pilot applies) */}
      <div className="rounded border border-sky-500/25 bg-sky-500/5 p-2 space-y-1.5">
        <Label className="text-[10px] text-sky-300">AI assistant — describe the job</Label>
        <div className="flex gap-1">
          <input
            className="flex-1 h-7 text-xs rounded border border-border bg-background px-1.5"
            placeholder="e.g. 幫呢個山坡做 3DGS / 影正射圖做地圖"
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !aiBusy) void askAssistant();
            }}
          />
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            disabled={aiBusy}
            onClick={() => void askAssistant()}
          >
            {aiBusy ? "…" : "Plan"}
          </Button>
        </div>
        {aiProposal && (
          <div className="text-[10px] space-y-1">
            <p className="text-foreground/90">{aiProposal.reply}</p>
            <div className="flex flex-wrap gap-1">
              <Badge variant="secondary" className="text-[10px]">{aiProposal.deliverable}</Badge>
              <Badge variant="secondary" className="text-[10px]">{aiProposal.altitudeM} m</Badge>
              <Badge variant="secondary" className="text-[10px]">fwd {aiProposal.forwardOverlapPct}%</Badge>
              <Badge variant="secondary" className="text-[10px]">side {aiProposal.sideOverlapPct}%</Badge>
              {aiProposal.terrainFollow && (
                <Badge variant="secondary" className="text-[10px]">DTM follow</Badge>
              )}
              <span className="text-muted-foreground self-center">{aiProposal.engine}</span>
            </div>
            <Button size="sm" variant="outline" className="h-7 text-xs w-full" onClick={applyProposal}>
              Apply suggestion (you can still tweak)
            </Button>
          </div>
        )}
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
        {compatible.capture !== "photo" ? (
          <>
            <div>
              <Label className="text-[10px]">Video speed (m/s)</Label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={15}
                className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
                value={videoSpeed}
                onChange={(e) => setVideoSpeed(Number(e.target.value) || 0)}
              />
            </div>
            <div>
              <Label className="text-[10px]">Frame extract (fps)</Label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={10}
                className="w-full h-7 text-xs rounded border border-border bg-background px-1.5"
                value={extractFps}
                onChange={(e) => setExtractFps(Number(e.target.value) || 1)}
              />
            </div>
          </>
        ) : kind === "grid" || kind === "corridor" ? (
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
          Gimbal:{" "}
          <b className="text-foreground">
            {sensor.dualLens360
              ? `fixed ±90° (dual ${sensor.lensFovDeg ?? 200}° lens)`
              : `${compatible.gimbalPitch}°`}
          </b>{" "}
          ·{" "}
          {compatible.capture === "photo" ? (
            <>Trigger: <b className="text-foreground">{compatible.trigger}</b></>
          ) : (
            <>Capture: <b className="text-foreground">{compatible.capture === "video360" ? "360° video" : "video"}</b></>
          )}
        </span>
        {videoPlan && (
          <>
            <span>
              Frame spacing: <b className="text-foreground">{videoPlan.frameSpacingM.toFixed(2)} m</b>
            </span>
            <span>
              Forward overlap:{" "}
              <b className={videoPlan.forwardOverlap! >= 0.8 ? "text-emerald-400" : videoPlan.forwardOverlap! >= 0.6 ? "text-amber-400" : "text-red-400"}>
                {Math.round(videoPlan.forwardOverlap! * 100)}%
              </b>
            </span>
            <span className="col-span-2">
              Side overlap:{" "}
              {videoPlan.sideOverlap != null ? (
                <b className={videoPlan.sideOverlap >= 0.6 ? "text-emerald-400" : "text-amber-400"}>
                  {Math.round(videoPlan.sideOverlap * 100)}%
                </b>
              ) : (
                <b className="text-muted-foreground">ring — no parallel lines</b>
              )}{" "}
              · overlap limit @ {fwdPct}%: <b className="text-foreground">{videoPlan.maxSpeedMs!.toFixed(1)} m/s</b>
              <span className="text-muted-foreground"> (sharpness limit 2.2–3.3 m/s)</span>
            </span>
          </>
        )}
      </div>

      {kind === "corridor" && (
        <div className="text-[10px] text-muted-foreground">
          Single-pass footprint {plan.footprintWM.toFixed(1)} m · corridor width{" "}
          {corridorParams?.widthM ?? 0} m →{" "}
          {Math.max(
            2,
            Math.floor(
              (corridorParams?.widthM ?? 0) / Math.max(2, plan.lineSpacingM),
            ) + 1,
          )}{" "}
          passes. Set width to {plan.footprintWM.toFixed(1)} m for one pass.
        </div>
      )}
      <label className="flex items-center gap-1.5 text-[10px] cursor-pointer">
        <input
          type="checkbox"
          checked={terrainFollow}
          onChange={(e) => {
            setTerrainFollow(e.target.checked);
            setTerrainFollowEnabled(e.target.checked);
          }}
          className="rounded"
        />
        Terrain follow with HK DTM (bake heights relative to take-off)
      </label>

      <ul className="text-[10px] text-muted-foreground list-disc pl-4 space-y-0.5">
        {compatible.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
        {videoPlan?.notes.map((n) => (
          <li key={n} className="text-sky-300">{n}</li>
        ))}
      </ul>

      {kind === "grid" && (
        <Button size="sm" variant="outline" onClick={applyGrid} className="w-full h-7 text-xs">
          Use these values (altitude, spacing{compatible.crosshatch ? ", crosshatch" : ""})
        </Button>
      )}
      {kind === "corridor" && (
        <Button size="sm" variant="outline" onClick={applyCorridor} className="w-full h-7 text-xs">
          Use these values (altitude, line spacing)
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
