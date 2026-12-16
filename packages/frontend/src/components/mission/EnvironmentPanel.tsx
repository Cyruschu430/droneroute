import { useEffect, useMemo, useState } from "react";
import SunCalc from "suncalc";
import { api } from "@/lib/api";
import { useMissionStore } from "@/store/missionStore";
import { droneMaxWindMs } from "@/lib/hkPlanner";

interface SupNotice {
  docRef: string;
  title: string;
  lastUpdate?: string;
  url?: string | null;
}
interface SupResp {
  notices?: SupNotice[];
  fetchedAt?: string | null;
}

const HK_FALLBACK: [number, number] = [22.351, 114.150];

interface WeatherResp {
  stale?: boolean;
  current?: {
    temperature_2m: number;
    relative_humidity_2m: number;
    wind_speed_10m: number;
    wind_gusts_10m: number;
    wind_direction_10m: number;
    precipitation: number;
    weather_code: number;
  };
  hourly?: {
    time: string[];
    wind: number[];
    gust: number[];
    precipProb: number[];
    cloud: number[];
    visibility: number[];
    temperature: number[];
  };
  hko?: {
    updateTime: string | null;
    warningMessage: string;
    forecast: { date: string; week: string; minTemp: number | null; maxTemp: number | null; weather: string; wind: string; psr: string | null }[];
    generalSituation: string;
  } | null;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
function compass(deg: number): string {
  return COMPASS[Math.round(deg / 45) % 8] ?? "";
}

function fmtTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/**
 * Hong Kong environment panel: sun position / daylight window (Cap. 448G
 * daylight-only rule), HKO open data and an hourly wind/gust forecast for the
 * next 24 h with a go/no-go check against the selected drone's wind rating.
 */
export function EnvironmentPanel() {
  const waypoints = useMissionStore((s) => s.waypoints);
  const config = useMissionStore((s) => s.config);
  const center = useMemo<[number, number]>(() => {
    if (waypoints.length === 0) return HK_FALLBACK;
    const lat = waypoints.reduce((s, w) => s + w.latitude, 0) / waypoints.length;
    const lng = waypoints.reduce((s, w) => s + w.longitude, 0) / waypoints.length;
    return [lat, lng];
  }, [waypoints]);

  const [data, setData] = useState<WeatherResp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sup, setSup] = useState<SupResp | null>(null);

  const load = () => {
    setLoading(true);
    setErr(null);
    api
      .get<WeatherResp>(`/weather?lat=${center[0].toFixed(3)}&lng=${center[1].toFixed(3)}`)
      .then(setData)
      .catch((e: Error) => setErr(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    api
      .get<SupResp>("/airspace/notices")
      .then(setSup)
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0].toFixed(2), center[1].toFixed(2)]);

  const now = new Date();
  const times = SunCalc.getTimes(now, center[0], center[1]);
  const pos = SunCalc.getPosition(now, center[0], center[1]);
  const sunAlt = (pos.altitude * 180) / Math.PI;
  const sunAz = ((pos.azimuth * 180) / Math.PI + 180) % 360;
  // CAD guidance: daylight = sunrise − 30 min to sunset + 30 min.
  const daylightStart = new Date(times.sunrise.getTime() - 30 * 60000);
  const daylightEnd = new Date(times.sunset.getTime() + 30 * 60000);
  const shadowRatio = sunAlt > 2 ? 1 / Math.tan((sunAlt * Math.PI) / 180) : null;

  const maxWind = droneMaxWindMs(config.droneEnumValue);
  const gustNow = data?.current?.wind_gusts_10m ?? null;
  const windNow = data?.current?.wind_speed_10m ?? null;
  const verdict =
    gustNow == null
      ? null
      : gustNow > maxWind
        ? { label: "NO-GO (gusts above drone rating)", tone: "bg-red-600/80" }
        : gustNow > maxWind * 0.7
          ? { label: "CAUTION (gusts 70–100 % of rating)", tone: "bg-amber-600/80" }
          : { label: "GO (wind within rating)", tone: "bg-emerald-600/80" };

  const hours = useMemo(() => {
    const h = data?.hourly;
    if (!h) return [];
    return h.time.slice(0, 24).map((t, i) => ({
      t: t.slice(11, 16),
      wind: h.wind[i],
      gust: h.gust[i],
      precip: h.precipProb[i],
      cloud: h.cloud[i],
    }));
  }, [data]);

  return (
    <div className="space-y-2 text-[11px]">
      <div className="flex items-center justify-between">
        <span className="text-[10px] text-muted-foreground">
          {center[0].toFixed(3)}, {center[1].toFixed(3)}
        </span>
        <button onClick={load} className="text-[10px] text-primary hover:underline">
          {loading ? "loading…" : "refresh"}
        </button>
      </div>

      {/* Sun */}
      <div className="rounded border border-border p-2 space-y-0.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">Sun</div>
        <div>Sunrise {fmtTime(times.sunrise)} · Sunset {fmtTime(times.sunset)}</div>
        <div>HK daylight window {fmtTime(daylightStart)} – {fmtTime(daylightEnd)}</div>
        <div>
          Now: altitude {sunAlt.toFixed(0)}° · azimuth {sunAz.toFixed(0)}° ({compass(sunAz)})
          {shadowRatio != null && <> · shadow ×{shadowRatio.toFixed(1)}</>}
        </div>
        <div className="text-muted-foreground">
          Golden hour {fmtTime(times.goldenHour)} – {fmtTime(times.sunset)}
        </div>
      </div>

      {/* Temporary airspace notices (HKAIP AIP SUP) */}
      {sup && (sup.notices?.length ?? 0) > 0 && (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">
            AIP SUP — temporary restrictions
          </div>
          {sup.notices!.map((n) => (
            <div key={n.docRef}>
              <span className="font-medium">SUP {n.docRef}</span> {n.title}
              {n.url && (
                <>
                  {" "}
                  <a href={n.url} target="_blank" rel="noreferrer" className="text-amber-300 underline">
                    PDF
                  </a>
                </>
              )}
            </div>
          ))}
          <div className="text-[9px] text-muted-foreground">
            Temporary RFZ geometry is in the SUP PDF — check before flying.
          </div>
        </div>
      )}

      {/* Weather */}
      <div className="rounded border border-border p-2 space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">Weather</span>
          {verdict && (
            <span className={`px-1.5 py-0.5 rounded text-[9px] text-white ${verdict.tone}`}>
              {verdict.label}
            </span>
          )}
        </div>
        {err && (
          <div className="flex items-start justify-between gap-2 text-red-400">
            <span>Weather unavailable: {err}</span>
            <button
              type="button"
              onClick={load}
              className="shrink-0 underline hover:text-red-300 text-[10px]"
            >
              retry
            </button>
          </div>
        )}
        {data?.stale && (
          <div className="text-[10px] text-amber-400">
            Showing last cached weather (upstream slow — press refresh to retry)
          </div>
        )}
        {data?.current && (
          <div>
            {data.current.temperature_2m.toFixed(0)} °C · RH {data.current.relative_humidity_2m}% · wind{" "}
            {data.current.wind_speed_10m.toFixed(1)} m/s ({compass(data.current.wind_direction_10m)}) · gust{" "}
            {data.current.wind_gusts_10m.toFixed(1)} m/s
            <div className="text-muted-foreground">
              Drone wind rating: {maxWind} m/s
            </div>
          </div>
        )}
        {hours.length > 0 && (
          <div className="grid grid-cols-6 gap-x-1 gap-y-0.5 text-[10px]">
            {hours.map((h) => (
              <div key={h.t} className="leading-tight">
                <div className="text-muted-foreground">{h.t}</div>
                <div className={h.gust > maxWind ? "text-red-400" : ""}>
                  {h.gust?.toFixed(0) ?? "–"}
                </div>
                <div className="text-muted-foreground">{h.precip ?? 0}%</div>
              </div>
            ))}
          </div>
        )}
        {hours.length > 0 && (
          <div className="text-[9px] text-muted-foreground">
            Cell = hour / gust m/s (red = above rating) / rain probability
          </div>
        )}
        {data?.hko && (
          <div className="space-y-1 pt-1 border-t border-border/60">
            {data.hko.warningMessage && (
              <div className="text-amber-400">HKO warning: {data.hko.warningMessage}</div>
            )}
            {data.hko.forecast.slice(0, 3).map((f) => (
              <div key={f.date}>
                <span className="font-medium">{f.week}</span>{" "}
                {f.minTemp ?? "?"}–{f.maxTemp ?? "?"} °C · {f.weather}
                <div className="text-muted-foreground">Wind: {f.wind}</div>
              </div>
            ))}
            {data.hko.generalSituation && (
              <div className="text-muted-foreground">{data.hko.generalSituation}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
