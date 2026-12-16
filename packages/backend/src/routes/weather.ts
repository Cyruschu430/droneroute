import { Router } from "express";

export const weatherRoutes = Router();

/**
 * GET /api/weather?lat=..&lng=..
 *
 * Merges point weather (Open-Meteo, keyless, hourly wind/gust/precip/cloud for
 * the next 48 h — the flight-window numbers) with HKO open data (local warnings
 * and the 9-day forecast text). Cached for 10 minutes per 0.05° cell.
 */

interface CacheEntry {
  at: number;
  body: unknown;
}

const cache = new Map<string, CacheEntry>();
const TTL_MS = 10 * 60 * 1000;

const HKO_BASE = "https://data.weather.gov.hk/weatherAPI/opendata/weather.php";

async function getJson(url: string, tries = 2): Promise<unknown> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "droneroute-hk/1.0" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`upstream ${res.status}`);
      const data = await res.json();
      if (data && typeof data === "object" && "error" in (data as object) && !("hourly" in (data as object))) {
        throw new Error(`upstream error: ${String((data as { reason?: unknown }).reason ?? "unknown")}`);
      }
      return data;
    } catch (err) {
      lastErr = err;
      if (i < tries - 1) await new Promise((r) => setTimeout(r, 600));
    }
  }
  throw lastErr;
}

weatherRoutes.get("/weather", async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    res.status(400).json({ error: "lat and lng are required" });
    return;
  }
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) {
    res.json(hit.body);
    return;
  }

  try {
    const omUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
      `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,weather_code` +
      `&hourly=temperature_2m,wind_speed_10m,wind_gusts_10m,precipitation_probability,cloud_cover,visibility` +
      `&wind_speed_unit=ms&timezone=Asia%2FHong_Kong&forecast_hours=48`;

    const [om, rhr, fnd, flw] = await Promise.all([
      getJson(omUrl) as Promise<Record<string, any>>,
      getJson(`${HKO_BASE}?dataType=rhrread&lang=en`).catch(() => null) as Promise<
        Record<string, any> | null
      >,
      getJson(`${HKO_BASE}?dataType=fnd&lang=en`).catch(() => null) as Promise<
        Record<string, any> | null
      >,
      getJson(`${HKO_BASE}?dataType=flw&lang=en`).catch(() => null) as Promise<
        Record<string, any> | null
      >,
    ]);

    const h = om.hourly ?? {};
    const hko = rhr
      ? {
          updateTime: rhr.updateTime ?? null,
          temperature: (rhr.temperature?.data ?? []).map((d: any) => ({
            place: d.place,
            value: d.value,
            unit: d.unit,
          })),
          humidity: (rhr.humidity?.data ?? []).map((d: any) => ({
            place: d.place,
            value: d.value,
            unit: d.unit,
          })),
          uv: rhr.uvindex?.data ?? null,
          warningMessage: rhr.warningMessage ?? "",
          forecast: (fnd?.weatherForecast ?? []).map((f: any) => ({
            date: f.forecastDate,
            week: f.week,
            minTemp: f.forecastMintemp?.value ?? null,
            maxTemp: f.forecastMaxtemp?.value ?? null,
            weather: f.forecastWeather ?? "",
            wind: f.forecastWind ?? "",
            psr: f.PSR ?? null,
          })),
          generalSituation: flw?.generalSituation ?? "",
          forecastPeriod: flw?.forecastPeriod ?? "",
          forecastDesc: flw?.forecastDesc ?? "",
          outlook: flw?.outlook ?? "",
        }
      : null;

    const body = {
      location: { lat, lng },
      current: om.current ?? null,
      hourly: {
        time: h.time ?? [],
        wind: h.wind_speed_10m ?? [],
        gust: h.wind_gusts_10m ?? [],
        precipProb: h.precipitation_probability ?? [],
        cloud: h.cloud_cover ?? [],
        visibility: h.visibility ?? [],
        temperature: h.temperature_2m ?? [],
      },
      hko,
      fetchedAt: new Date().toISOString(),
    };
    if (cache.size >= 60) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { at: Date.now(), body });
    res.json(body);
  } catch (err) {
    // Serve stale cached weather rather than failing the whole panel
    if (hit) {
      res.json({ ...(hit.body as object), stale: true });
      return;
    }
    console.error("Weather fetch error:", err);
    res.status(502).json({ error: "Weather upstream unavailable — try Refresh" });
  }
});
