import { api } from "@/lib/api";
import { toast } from "sonner";
import { useMissionStore } from "@/store/missionStore";
import { bakeTerrainFollow } from "@/lib/hkPlanner";
export { bakeTerrainFollow };

/** Chunked POST /api/terrain (cap 500 points per request). */
export async function sampleTerrain(
  pts: [number, number][],
): Promise<(number | null)[]> {
  const out: (number | null)[] = [];
  for (let i = 0; i < pts.length; i += 500) {
    const chunk = pts.slice(i, i + 500);
    const res = await api.post<{ elevations: (number | null)[] }>("/terrain", {
      pts: chunk,
    });
    out.push(...res.elevations);
  }
  return out;
}

const TF_KEY = "hk_terrain_follow";

export function terrainFollowEnabled(): boolean {
  return localStorage.getItem(TF_KEY) === "1";
}

export function setTerrainFollowEnabled(v: boolean) {
  if (v) localStorage.setItem(TF_KEY, "1");
  else localStorage.removeItem(TF_KEY);
}

/**
 * Convenience wrapper used by the template apply + 3DGS paths: samples the
 * backend DTM and mutates the waypoint heights, switching the mission to
 * relative-to-start-point heights. Shows the toast itself.
 */
export async function applyTerrainFollow<
  T extends { latitude: number; longitude: number; height: number; useGlobalHeight?: boolean },
>(waypoints: T[]): Promise<T[]> {
  try {
    const elev = await sampleTerrain(
      waypoints.map((w) => [w.latitude, w.longitude] as [number, number]),
    );
    const baked = bakeTerrainFollow(waypoints, elev);
    if (!baked) {
      toast.warning("No HK DTM coverage here — heights left as AGL");
      return waypoints;
    }
    useMissionStore.getState().setConfig({ heightMode: "relativeToStartPoint" });
    toast.success("HK DTM terrain follow baked (heights relative to take-off)");
    return baked;
  } catch (e) {
    toast.error(`Terrain lookup failed: ${(e as Error).message}`);
    return waypoints;
  }
}
