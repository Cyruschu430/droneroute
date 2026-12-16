import { useState, useRef, useEffect } from "react";
import { Search } from "lucide-react";
import { useMissionStore } from "@/store/missionStore";
import { usePreferencesStore } from "@/store/preferencesStore";
import {
  speedLabel,
  heightLabel,
  toDisplaySpeed,
  fromDisplaySpeed,
  toDisplayHeight,
  fromDisplayHeight,
  speedRange,
} from "@/lib/units";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DRONE_MODELS } from "@droneroute/shared";
import type {
  HeadingMode,
  FinishAction,
  RCLostAction,
  HeightMode,
  FlyToWaylineMode,
} from "@droneroute/shared";

/** Drone model picker with a filter box (32+ models). */
function DroneModelPicker({
  value,
  onPick,
}: {
  value: string;
  onPick: (m: (typeof DRONE_MODELS)[number]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);
  const needle = q.trim().toLowerCase();
  const list = needle
    ? DRONE_MODELS.filter((d) => d.label.toLowerCase().includes(needle))
    : DRONE_MODELS;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQ("");
        }}
        className="flex h-8 w-full items-center justify-between rounded-md border border-border bg-secondary/50 px-2.5 text-xs text-foreground hover:bg-secondary/70"
        title="Choose drone model (searchable)"
      >
        <span className="truncate">{value || "Select drone model"}</span>
        <Search className="h-3 w-3 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div className="mt-1 rounded-md border border-border bg-popover shadow-xl p-1.5 space-y-1.5">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
            <Input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search drone model…"
              className="h-7 text-xs pl-7"
            />
          </div>
          <div className="max-h-48 overflow-y-auto space-y-0.5">
            {list.length === 0 ? (
              <div className="px-2 py-1.5 text-[11px] text-muted-foreground">
                No model matches “{q}”
              </div>
            ) : (
              list.map((d) => {
                const active = d.label === value;
                return (
                  <button
                    key={`${d.droneEnumValue}-${d.droneSubEnumValue}`}
                    type="button"
                    onClick={() => {
                      onPick(d);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                      active
                        ? "bg-primary text-primary-foreground"
                        : "hover:bg-accent text-foreground"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function MissionConfig() {
  const { config, setConfig, waypoints, bulkUpdateWaypoints } = useMissionStore();
  const unitSystem = usePreferencesStore((s) => s.preferences.unitSystem);

  const selectedDrone = DRONE_MODELS.find(
    (d) =>
      d.droneEnumValue === config.droneEnumValue &&
      d.droneSubEnumValue === config.droneSubEnumValue,
  );

  return (
    <div className="p-3 space-y-3">
      <div>
        <Label className="text-xs">Drone model</Label>
        <DroneModelPicker
          value={selectedDrone?.label ?? ""}
          onPick={(model) => {
            setConfig({
              droneEnumValue: model.droneEnumValue,
              droneSubEnumValue: model.droneSubEnumValue,
              payloadEnumValue: model.payloads[0]?.payloadEnumValue || 0,
            });
            // 360° drone: fixed ±90° lenses — pin existing waypoints too
            if (model.is360) bulkUpdateWaypoints({ gimbalPitchAngle: -90 });
          }}
        />
      </div>

      {selectedDrone && selectedDrone.wpmlSupported === false && (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[10px] text-amber-300">
          Consumer model — DJI Fly / Pilot 2 ignores WPML KMZ for this drone.
          Export the Litchi CSV instead (Litchi app / Litchi Fly buttons).
        </div>
      )}
      {selectedDrone && selectedDrone.payloads.length > 1 && (
        <div>
          <Label className="text-xs">Payload</Label>
          <Select
            value={String(config.payloadEnumValue)}
            onValueChange={(v) => setConfig({ payloadEnumValue: parseInt(v) })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {selectedDrone.payloads.map((p) => (
                <SelectItem
                  key={p.payloadEnumValue}
                  value={String(p.payloadEnumValue)}
                >
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {selectedDrone?.is360 && (
        <div className="rounded border border-primary/40 bg-primary/10 p-2 text-[11px] text-primary">
          360° dual-lens drone: two fixed ~200° cameras (−90° down / +90° up)
          stitched to a full sphere. New waypoints default to −90° and the
          gimbal pitch is locked to ±90°.
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-xs">
            Global flight speed ({speedLabel(unitSystem)})
          </Label>
          <Input
            type="number"
            value={toDisplaySpeed(config.autoFlightSpeed, unitSystem)}
            onChange={(e) =>
              setConfig({
                autoFlightSpeed: fromDisplaySpeed(
                  parseFloat(e.target.value) || 1,
                  unitSystem,
                ),
              })
            }
            min={speedRange(unitSystem).min}
            max={speedRange(unitSystem).max}
            step={speedRange(unitSystem).step}
            className="h-8 text-xs"
          />
        </div>
        <div>
          <Label className="text-xs">
            Takeoff height ({heightLabel(unitSystem)})
          </Label>
          <Input
            type="number"
            value={toDisplayHeight(config.takeOffSecurityHeight, unitSystem)}
            onChange={(e) =>
              setConfig({
                takeOffSecurityHeight: fromDisplayHeight(
                  parseFloat(e.target.value) || 1.2,
                  unitSystem,
                ),
              })
            }
            min={1.2}
            max={1500}
            className="h-8 text-xs"
          />
        </div>
      </div>

      <div className="rounded-md border border-border bg-secondary/30 p-2 space-y-1.5">
        <label className="flex items-start gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={!!config.advancedSpeedMode}
            onChange={(e) => {
              const on = e.target.checked;
              setConfig({ advancedSpeedMode: on });
              if (!on) bulkUpdateWaypoints({ useGlobalSpeed: true });
            }}
            className="mt-0.5 accent-[#5e6ad2]"
          />
          <span>
            Advanced — customise speed per waypoint
            <span className="block text-[10px] text-muted-foreground">
              Off: every waypoint flies at the global flight speed. On: override
              speed one by one in the waypoint editor.
            </span>
          </span>
        </label>
        {waypoints.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => bulkUpdateWaypoints({ useGlobalSpeed: true })}
            className="w-full h-7 text-[11px]"
          >
            Apply global speed to all {waypoints.length} waypoints
          </Button>
        )}
      </div>

      <div>
        <Label className="text-xs">Max battery (min)</Label>
        <Input
          type="number"
          value={config.maxBatteryMinutes}
          onChange={(e) =>
            setConfig({
              maxBatteryMinutes: Math.max(1, parseInt(e.target.value) || 1),
            })
          }
          min={1}
          max={120}
          step={1}
          className="h-8 text-xs"
        />
        <div className="text-[10px] text-muted-foreground mt-0.5">
          Warning when flight time exceeds this limit
        </div>
      </div>

      <div>
        <Label className="text-xs">Height reference</Label>
        <Select
          value={config.heightMode}
          onValueChange={(v) => setConfig({ heightMode: v as HeightMode })}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="relativeToStartPoint">
              Relative to start
            </SelectItem>
            <SelectItem value="aboveGroundLevel">Above ground level</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs">Heading mode</Label>
        <Select
          value={config.globalHeadingMode}
          onValueChange={(v) =>
            setConfig({ globalHeadingMode: v as HeadingMode })
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="followWayline">Follow wayline</SelectItem>
            <SelectItem value="manually">Manual</SelectItem>
            <SelectItem value="fixed">Fixed</SelectItem>
            <SelectItem value="smoothTransition">Smooth transition</SelectItem>
            <SelectItem value="towardPOI">Toward POI</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs">Fly-to mode</Label>
        <Select
          value={config.flyToWaylineMode}
          onValueChange={(v) =>
            setConfig({ flyToWaylineMode: v as FlyToWaylineMode })
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="safely">Safely (climb then fly)</SelectItem>
            <SelectItem value="pointToPoint">
              Point to point (direct)
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs">Finish action</Label>
        <Select
          value={config.finishAction}
          onValueChange={(v) => setConfig({ finishAction: v as FinishAction })}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="goHome">Go home</SelectItem>
            <SelectItem value="autoLand">Auto land</SelectItem>
            <SelectItem value="gotoFirstWaypoint">Go to first WP</SelectItem>
            <SelectItem value="noAction">No action (hover)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs">RC lost action</Label>
        <Select
          value={config.executeRCLostAction}
          onValueChange={(v) =>
            setConfig({ executeRCLostAction: v as RCLostAction })
          }
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="goBack">Go back (RTH)</SelectItem>
            <SelectItem value="landing">Land</SelectItem>
            <SelectItem value="hover">Hover</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="text-xs">
          Transit speed ({speedLabel(unitSystem)})
        </Label>
        <Input
          type="number"
          value={toDisplaySpeed(config.globalTransitionalSpeed, unitSystem)}
          onChange={(e) =>
            setConfig({
              globalTransitionalSpeed: fromDisplaySpeed(
                parseFloat(e.target.value) || 1,
                unitSystem,
              ),
            })
          }
          min={speedRange(unitSystem).min}
          max={speedRange(unitSystem).max}
          step={speedRange(unitSystem).step}
          className="h-8 text-xs"
        />
        <div className="text-[10px] text-muted-foreground mt-0.5">
          Speed to fly to first waypoint
        </div>
      </div>
    </div>
  );
}
