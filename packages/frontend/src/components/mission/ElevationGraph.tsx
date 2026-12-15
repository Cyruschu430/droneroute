import { useRef, useState, useCallback, useEffect, useMemo } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useMissionStore } from "@/store/missionStore";
import type { SelectionMode } from "@/store/missionStore";
import { sampleTerrain } from "@/lib/terrain";

const GRAPH_HEIGHT = 100;
const PAD_TOP = 14;
const PAD_BOTTOM = 14;
const PAD_LEFT = 28;
const PAD_RIGHT = 28;
const CIRCLE_RADIUS = 11;
const CIRCLE_RADIUS_ACTIVE = 13;
const MIN_HEIGHT = 2;
const MAX_HEIGHT = 500;
const MIN_SPACING = 44;

const LS_KEY = "elevationChartOpen";

interface TerrainSample {
  /** Fractional waypoint position (i + t along leg i→i+1). */
  f: number;
  elev: number | null;
}

export function ElevationGraph() {
  const waypoints = useMissionStore((s) => s.waypoints);
  const config = useMissionStore((s) => s.config);
  const selectedIndices = useMissionStore((s) => s.selectedWaypointIndices);
  const updateWaypoint = useMissionStore((s) => s.updateWaypoint);
  const selectWaypoint = useMissionStore((s) => s.selectWaypoint);

  const svgRef = useRef<SVGSVGElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const pointerStart = useRef<{
    x: number;
    y: number;
    index: number;
    event: React.PointerEvent;
  } | null>(null);
  const didDrag = useRef(false);
  const [expanded, setExpanded] = useState(
    () => localStorage.getItem(LS_KEY) !== "false",
  );
  const [profile, setProfile] = useState<TerrainSample[] | null>(null);

  const toggleExpanded = useCallback(() => {
    setExpanded((prev) => {
      const next = !prev;
      localStorage.setItem(LS_KEY, String(next));
      return next;
    });
  }, []);

  // Measure container width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(entry.contentRect.width);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Terrain profile along the route (HK DTM via /api/terrain)
  const coordKey = waypoints
    .map((w) => `${w.latitude.toFixed(5)},${w.longitude.toFixed(5)}`)
    .join(";");
  useEffect(() => {
    if (waypoints.length < 2) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    const legD: number[] = [];
    let total = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const d = Math.hypot(
        (waypoints[i + 1].latitude - waypoints[i].latitude) * 110540,
        (waypoints[i + 1].longitude - waypoints[i].longitude) *
          111320 *
          Math.cos((waypoints[i].latitude * Math.PI) / 180),
      );
      legD.push(d);
      total += d;
    }
    const target = Math.max(total / 140, 1);
    const pts: [number, number][] = [];
    const fs: number[] = [];
    for (let i = 0; i < legD.length; i++) {
      const k = Math.max(1, Math.min(12, Math.round(legD[i] / target)));
      const a = waypoints[i];
      const b = waypoints[i + 1];
      for (let j = 0; j <= k; j++) {
        const t = j / k;
        fs.push(i + t);
        pts.push([
          a.latitude + (b.latitude - a.latitude) * t,
          a.longitude + (b.longitude - a.longitude) * t,
        ]);
      }
    }
    sampleTerrain(pts)
      .then((elevs) => {
        if (cancelled) return;
        setProfile(fs.map((f, idx) => ({ f, elev: elevs[idx] })));
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordKey]);

  const terrainReady = !!profile && profile.some((p) => p.elev != null);

  // Ground elevation at each waypoint + absolute flight altitude per waypoint
  const { groundAtWp, absAlt, offsets } = useMemo(() => {
    const g: (number | null)[] = waypoints.map(() => null);
    if (terrainReady && profile) {
      for (const p of profile) {
        const r = Math.round(p.f);
        if (Math.abs(p.f - r) < 1e-6 && p.elev != null) g[r] = p.elev;
      }
    }
    const takeoff = g.find((v) => v != null) ?? null;
    const mode = config.heightMode;
    const offs = waypoints.map((wp, i) => {
      if (!terrainReady) return 0;
      if (mode === "EGM96") return 0;
      if (mode === "aboveGroundLevel") return g[i] ?? takeoff ?? 0;
      return takeoff ?? g[i] ?? 0; // relativeToStartPoint
    });
    return {
      groundAtWp: g,
      offsets: offs,
      absAlt: waypoints.map((wp, i) => wp.height + offs[i]),
    };
  }, [waypoints, profile, terrainReady, config.heightMode]);

  // SVG width: ensure minimum spacing between waypoints
  const effectiveWidth = containerWidth || 320;
  const neededWidth =
    waypoints.length <= 1
      ? effectiveWidth
      : PAD_LEFT + PAD_RIGHT + (waypoints.length - 1) * MIN_SPACING;
  const svgWidth = Math.max(effectiveWidth, neededWidth);

  const plotW = svgWidth - PAD_LEFT - PAD_RIGHT;
  const plotH = GRAPH_HEIGHT - PAD_TOP - PAD_BOTTOM;

  // Y scale (absolute altitudes when DTM is available)
  const yVals = [...absAlt];
  if (terrainReady && profile) {
    for (const p of profile) if (p.elev != null) yVals.push(p.elev);
  }
  const rawMin = Math.min(...yVals);
  const rawMax = Math.max(...yVals);
  const spread = rawMax - rawMin;
  const yPad = Math.max(spread * 0.2, 8);
  const yMin = Math.floor(rawMin - yPad);
  const yMax = Math.ceil(rawMax + yPad);

  const toX = useCallback(
    (i: number) => {
      if (waypoints.length === 1) return PAD_LEFT + plotW / 2;
      return PAD_LEFT + (i / (waypoints.length - 1)) * plotW;
    },
    [waypoints.length, plotW],
  );

  const toY = useCallback(
    (h: number) => {
      if (yMax === yMin) return PAD_TOP + plotH / 2;
      return PAD_TOP + plotH - ((h - yMin) / (yMax - yMin)) * plotH;
    },
    [yMin, yMax, plotH],
  );

  const fromYAbs = useCallback(
    (py: number) => {
      if (yMax === yMin) return rawMin;
      return yMin + ((PAD_TOP + plotH - py) / plotH) * (yMax - yMin);
    },
    [yMin, yMax, plotH, rawMin],
  );

  // Drag handlers (with click-to-select detection)
  const CLICK_THRESHOLD = 3; // px — below this, treat as click

  const handlePointerDown = useCallback(
    (e: React.PointerEvent, wpIndex: number) => {
      e.preventDefault();
      (e.target as SVGElement).setPointerCapture(e.pointerId);
      pointerStart.current = {
        x: e.clientX,
        y: e.clientY,
        index: wpIndex,
        event: e,
      };
      didDrag.current = false;
      setDraggingIndex(wpIndex);
    },
    [],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (draggingIndex === null) return;
      const svg = svgRef.current;
      if (!svg) return;

      if (pointerStart.current && !didDrag.current) {
        const dx = e.clientX - pointerStart.current.x;
        const dy = e.clientY - pointerStart.current.y;
        if (Math.sqrt(dx * dx + dy * dy) < CLICK_THRESHOLD) return;
        didDrag.current = true;
      }

      const rect = svg.getBoundingClientRect();
      const py = e.clientY - rect.top;
      const wi = waypoints.findIndex((w) => w.index === draggingIndex);
      if (wi < 0) return;
      const abs = fromYAbs(py) - offsets[wi];
      const newHeight = Math.round(
        Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, abs)),
      );
      updateWaypoint(draggingIndex, { height: newHeight });
    },
    [draggingIndex, fromYAbs, offsets, waypoints, updateWaypoint],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (draggingIndex !== null && pointerStart.current && !didDrag.current) {
        const nativeEvent = e.nativeEvent;
        let mode: SelectionMode = "replace";
        if (nativeEvent.ctrlKey || nativeEvent.metaKey) {
          mode = "toggle";
        } else if (nativeEvent.shiftKey) {
          mode = "range";
        }
        selectWaypoint(pointerStart.current.index, mode);
      }
      setDraggingIndex(null);
      pointerStart.current = null;
      didDrag.current = false;
    },
    [draggingIndex, selectWaypoint],
  );

  const handlePointerLeave = useCallback(() => {
    setDraggingIndex(null);
    pointerStart.current = null;
    didDrag.current = false;
  }, []);

  if (waypoints.length === 0) {
    return (
      <div
        ref={containerRef}
        className="border-t border-border bg-background/50"
      >
        <button
          className="flex items-center gap-2 w-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-300 hover:bg-zinc-800/40 transition-colors"
          onClick={toggleExpanded}
        >
          {expanded ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
          Elevation profile
        </button>
        {expanded && (
          <div className="px-3 py-4 text-[10px] text-muted-foreground text-center">
            Add waypoints to see the elevation profile
          </div>
        )}
      </div>
    );
  }

  // Terrain paths (ground surface along the route)
  let terrainLine = "";
  let terrainArea = "";
  if (terrainReady && profile) {
    const segs: string[] = [];
    profile.forEach((p) => {
      if (p.elev == null) return;
      const x = toX(p.f);
      const y = toY(p.elev);
      segs.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    });
    if (segs.length > 1) {
      terrainLine = `M ${segs.join(" L ")}`;
      const first = segs[0].split(",")[0];
      const last = segs[segs.length - 1].split(",")[0];
      terrainArea = `${terrainLine} L ${last},${PAD_TOP + plotH} L ${first},${PAD_TOP + plotH} Z`;
    }
  }

  // Compute edge-to-edge line segments between circles
  const edgeSegments: { x1: number; y1: number; x2: number; y2: number }[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const ax = toX(i);
    const ay = toY(absAlt[i]);
    const bx = toX(i + 1);
    const by = toY(absAlt[i + 1]);
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < CIRCLE_RADIUS * 2 + 4) continue;
    const nx = dx / dist;
    const ny = dy / dist;
    const rA =
      draggingIndex === waypoints[i].index
        ? CIRCLE_RADIUS_ACTIVE
        : CIRCLE_RADIUS;
    const rB =
      draggingIndex === waypoints[i + 1].index
        ? CIRCLE_RADIUS_ACTIVE
        : CIRCLE_RADIUS;
    edgeSegments.push({
      x1: ax + nx * (rA + 2),
      y1: ay + ny * (rA + 2),
      x2: bx - nx * (rB + 2),
      y2: by - ny * (rB + 2),
    });
  }

  return (
    <div ref={containerRef} className="border-t border-border bg-background/50">
      {/* Pinned header — always visible */}
      <button
        className="flex items-center gap-2 w-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-300 hover:bg-zinc-800/40 transition-colors"
        onClick={toggleExpanded}
      >
        {expanded ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
        Elevation profile
        {terrainReady && expanded && (
          <span className="ml-auto flex items-center gap-2 normal-case tracking-normal font-normal text-[9px] text-zinc-500">
            <span className="flex items-center gap-1">
              <span className="inline-block w-3 h-0.5 bg-blue-400" /> flight
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block w-3 h-2 bg-lime-500/40 border-t border-lime-400" />
              terrain (HK DTM)
            </span>
          </span>
        )}
      </button>

      {/* Collapsible body */}
      {expanded && (
        <div
          className="overflow-x-auto"
          style={{
            scrollbarWidth: "thin",
            scrollbarColor: "#334155 transparent",
          }}
        >
          <svg
            ref={svgRef}
            width={svgWidth}
            height={GRAPH_HEIGHT}
            className="select-none"
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerLeave}
          >
            {/* Full-pane background grid */}
            {(() => {
              const lines = [];
              const hCount = 5;
              for (let i = 0; i <= hCount; i++) {
                const y = (i / hCount) * GRAPH_HEIGHT;
                lines.push(
                  <line
                    key={`h-${i}`}
                    x1={0}
                    y1={y}
                    x2={svgWidth}
                    y2={y}
                    stroke="#475569"
                    strokeWidth={0.5}
                    opacity={0.3}
                  />,
                );
              }
              const vStep = 40;
              for (let x = 0; x <= svgWidth; x += vStep) {
                lines.push(
                  <line
                    key={`v-${x}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={GRAPH_HEIGHT}
                    stroke="#475569"
                    strokeWidth={0.5}
                    opacity={0.3}
                  />,
                );
              }
              return lines;
            })()}

            {/* Ground elevation (HK DTM) */}
            {terrainReady && terrainLine && (
              <>
                <path d={terrainArea} fill="#65a30d" fillOpacity={0.3} />
                <path
                  d={terrainLine}
                  fill="none"
                  stroke="#a3e635"
                  strokeWidth={1.5}
                />
              </>
            )}

            {/* Edge-to-edge dotted line segments between circles */}
            {edgeSegments.map((seg, i) => (
              <line
                key={`seg-${i}`}
                x1={seg.x1}
                y1={seg.y1}
                x2={seg.x2}
                y2={seg.y2}
                stroke="#60a5fa"
                strokeWidth={2}
                strokeLinecap="round"
                strokeDasharray="4,4"
                opacity={0.7}
              />
            ))}

            {/* Nodes */}
            {waypoints.map((wp, i) => {
              const cx = toX(i);
              const cy = toY(absAlt[i]);
              const isSelected = selectedIndices.has(wp.index);
              const isDragging = draggingIndex === wp.index;
              const r = isDragging ? CIRCLE_RADIUS_ACTIVE : CIRCLE_RADIUS;

              return (
                <g key={wp.index}>
                  <title>
                    {terrainReady && groundAtWp[i] != null
                      ? `Ground ${groundAtWp[i]!.toFixed(0)} m · drag to adjust altitude`
                      : "Drag to adjust altitude"}
                  </title>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r + 6}
                    fill="transparent"
                    style={{ cursor: isDragging ? "grabbing" : "grab" }}
                    onPointerDown={(e) => handlePointerDown(e, wp.index)}
                  />

                  {/* Circle background */}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={r}
                    fill={
                      isDragging
                        ? "#2563eb"
                        : isSelected
                          ? "#3b82f6"
                          : "#1e3a5f"
                    }
                    stroke={
                      isDragging
                        ? "#93c5fd"
                        : isSelected
                          ? "#60a5fa"
                          : "#3b82f6"
                    }
                    strokeWidth={isDragging ? 2 : 1.5}
                    style={{ cursor: isDragging ? "grabbing" : "grab" }}
                    onPointerDown={(e) => handlePointerDown(e, wp.index)}
                  />

                  {/* Waypoint number inside circle */}
                  <text
                    x={cx}
                    y={cy}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={isDragging || isSelected ? "#fff" : "#93c5fd"}
                    fontSize={r > 11 ? 10 : 9}
                    fontWeight={600}
                    style={{
                      pointerEvents: "none",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {i + 1}
                  </text>

                  {/* Height label above circle */}
                  <text
                    x={cx}
                    y={cy - r - 4}
                    textAnchor="middle"
                    fill={
                      isDragging
                        ? "#93c5fd"
                        : isSelected
                          ? "#60a5fa"
                          : "#94a3b8"
                    }
                    fontSize={9}
                    fontWeight={isDragging ? 700 : 500}
                    style={{
                      pointerEvents: "none",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {wp.height}m
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
