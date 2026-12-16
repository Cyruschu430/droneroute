import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { sampleTerrain } from "@/lib/terrain";
import {
  checkBuildingClearance,
  type BuildingFeature,
  type ClearanceHit,
} from "@/lib/buildingClearance";

interface Wp {
  index: number;
  latitude: number;
  longitude: number;
  height: number;
}

interface Cfg {
  heightMode: string;
}

/**
 * Building clearance check: loads LandsD building footprints (CSDI) for the
 * mission bbox, converts waypoint heights to absolute altitude with the HK
 * DTM and compares with building TopHeight. Returns plain warning objects.
 */
export function useBuildingClearance(
  waypoints: Wp[],
  config: Cfg,
): { id: string; message: string }[] {
  // Backend caps building queries at 0.05° — skip wide missions and say so
  const tooWide = useMemo(() => {
    if (waypoints.length === 0) return false;
    const lats = waypoints.map((w) => w.latitude);
    const lngs = waypoints.map((w) => w.longitude);
    return (
      Math.max(...lngs) - Math.min(...lngs) > 0.14 ||
      Math.max(...lats) - Math.min(...lats) > 0.14
    );
  }, [waypoints]);

  const bboxKey = useMemo(() => {
    if (waypoints.length === 0 || tooWide) return "";
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const w of waypoints) {
      if (w.latitude < minLat) minLat = w.latitude;
      if (w.latitude > maxLat) maxLat = w.latitude;
      if (w.longitude < minLng) minLng = w.longitude;
      if (w.longitude > maxLng) maxLng = w.longitude;
    }
    const pad = 40 / 110540;
    const padLng = pad / Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    return [minLng - padLng, minLat - pad, maxLng + padLng, maxLat + pad]
      .map((v) => v.toFixed(4))
      .join(",");
  }, [waypoints, tooWide]);

  const [buildings, setBuildings] = useState<{
    key: string;
    features: BuildingFeature[];
    truncated?: boolean;
  } | null>(null);
  useEffect(() => {
    if (!bboxKey) return;
    if (buildings?.key === bboxKey) return;
    let cancelled = false;
    api
      .get<{ features: BuildingFeature[]; truncated?: boolean }>(`/clearance/buildings?bbox=${bboxKey}`)
      .then((r) => {
        if (!cancelled)
          setBuildings({
            key: bboxKey,
            features: r.features ?? [],
            truncated: !!r.truncated,
          });
      })
      .catch(() => {
        if (!cancelled) setBuildings({ key: bboxKey, features: [] });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bboxKey]);

  const wpKey = waypoints
    .map((w) => `${w.latitude.toFixed(5)},${w.longitude.toFixed(5)},${w.height}`)
    .join(";");
  const [dem, setDem] = useState<{ key: string; elevs: (number | null)[] } | null>(null);
  useEffect(() => {
    if (waypoints.length === 0) return;
    if (dem?.key === wpKey) return;
    let cancelled = false;
    sampleTerrain(
      waypoints.map((w) => [w.latitude, w.longitude] as [number, number]),
    )
      .then((elevs) => {
        if (!cancelled) setDem({ key: wpKey, elevs });
      })
      .catch(() => {
        if (!cancelled) setDem({ key: wpKey, elevs: [] });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wpKey]);

  const hits: ClearanceHit[] = useMemo(() => {
    if (!buildings || buildings.features.length === 0 || waypoints.length === 0) return [];
    const elevs = dem?.elevs ?? [];
    const takeoff = elevs.find((v) => v != null) ?? null;
    const startGround = elevs.find((v) => v != null) ?? null;
    const altitudes = waypoints.map((w, i) => {
      if (config.heightMode === "EGM96") return w.height;
      const ground =
        config.heightMode === "aboveGroundLevel"
          ? (elevs[i] ?? takeoff)
          : startGround; // relativeToStartPoint is relative to the take-off point
      if (ground == null) return null;
      return ground + w.height;
    });
    return checkBuildingClearance(waypoints, altitudes, buildings.features);
  }, [buildings, waypoints, dem, config.heightMode]);

  return useMemo(() => {
    const out = hits.slice(0, 5).map((h) => ({
      id: `building-wp-${h.waypointIndex}`,
      message: `WP ${h.waypointIndex + 1}: ${h.waypointAltitudeM.toFixed(0)} m reaches ${h.buildingTopM.toFixed(0)} m ${h.buildingName} ${
        h.inside ? "(inside footprint)" : `(${Math.round(h.distanceM)} m away)`
      } — stay ≥ 10 m above the roof`,
    }));
    if (tooWide) {
      out.unshift({
        id: "building-coverage",
        message:
          "Building clearance not checked — mission spans over ~15 km (LandsD footprints are queried in ≤ 0.15° boxes; split the survey or check individual sites)",
      });
    } else if (buildings?.truncated) {
      out.unshift({
        id: "building-truncated",
        message:
          "Building clearance is partial — this area has more than 6,000 building footprints; check individual sites near tall buildings",
      });
    }
    return out;
  }, [hits, tooWide, buildings]);
}
