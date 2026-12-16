import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useMap } from "react-map-gl/maplibre";

export interface Hit {
  label: string;
  sub: string;
  lng: number;
  lat: number;
  /** Where the hit came from: HK address lookup or a place name. */
  tag?: string;
}

/** HK Address Lookup Service (ALS) — keyless, CORS *, addresses in EN / 中文. */
async function lookupAddresses(query: string): Promise<Hit[]> {
  const res = await fetch(
    `https://www.als.gov.hk/lookup?q=${encodeURIComponent(query)}&n=8`,
    { headers: { Accept: "application/json" } },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    SuggestedAddress?: {
      Address?: {
        PremisesAddress?: {
          EngPremisesAddress?: {
            BuildingName?: string;
            EngEstate?: { EstateName?: string };
            EngStreet?: { StreetName?: string; BuildingNoFrom?: string };
            EngDistrict?: { DcDistrict?: string };
          };
          ChiPremisesAddress?: {
            Region?: string;
            ChiDistrict?: { DcDistrict?: string };
            ChiStreet?: { StreetName?: string; BuildingNoFrom?: string };
            ChiEstate?: { EstateName?: string };
            BuildingName?: string;
          };
          GeospatialInformation?: { Latitude?: string; Longitude?: string };
        };
      };
    }[];
  };
  const hits: Hit[] = [];
  for (const s of data.SuggestedAddress ?? []) {
    const p = s.Address?.PremisesAddress;
    const g = p?.GeospatialInformation;
    const lat = Number(g?.Latitude);
    const lng = Number(g?.Longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const en = p?.EngPremisesAddress;
    const zh = p?.ChiPremisesAddress;
    const label =
      zh?.BuildingName || en?.BuildingName || zh?.ChiStreet?.StreetName || en?.EngStreet?.StreetName || "Address";
    const sub = [
      en?.EngStreet
        ? `${en.EngStreet.BuildingNoFrom ?? ""} ${en.EngStreet.StreetName ?? ""}`.trim()
        : "",
      zh?.ChiEstate?.EstateName || en?.EngEstate?.EstateName || "",
      zh?.ChiDistrict?.DcDistrict || en?.EngDistrict?.DcDistrict || "",
    ]
      .filter(Boolean)
      .join(" · ");
    hits.push({ label, sub, lng, lat, tag: "Address" });
  }
  return hits;
}

/** Place-name lookup (peaks, parks, attractions…) via backend Photon proxy. */
async function lookupPlaces(query: string): Promise<Hit[]> {
  try {
    const res = await fetch(`/api/geocode/places?q=${encodeURIComponent(query)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      places?: { label: string; sub: string; lng: number; lat: number; kind?: string }[];
    };
    return (data.places ?? []).map((pl) => ({
      label: pl.label,
      sub: pl.sub,
      lng: pl.lng,
      lat: pl.lat,
      tag: pl.kind || "Place",
    }));
  } catch {
    return [];
  }
}

async function lookup(query: string): Promise<Hit[]> {
  const [addresses, places] = await Promise.all([
    lookupAddresses(query),
    lookupPlaces(query),
  ]);
  const seen = new Set<string>();
  const merged: Hit[] = [];
  for (const h of [...addresses, ...places]) {
    const k = `${h.label.toLowerCase()}|${h.lng.toFixed(3)}|${h.lat.toFixed(3)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(h);
    if (merged.length >= 8) break;
  }
  return merged;
}

/**
 * Search box UI without any map dependency — usable in 2D (inside the
 * MapLibre Map) and in the 3D Cesium scene overlay.
 */
/** Map search box: HK address / place lookup with fly-to. */
export function SearchBoxCore({
  onPick,
}: {
  onPick?: (hit: Hit | null) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [searched, setSearched] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const run = (text: string) => {
    const term = text.trim();
    if (!term) {
      setHits([]);
      setSearched(false);
      return;
    }
    setBusy(true);
    lookup(term)
      .then((r) => {
        setHits(r);
        setSearched(true);
        setOpen(true);
      })
      .catch(() => {
        setHits([]);
        setSearched(true);
        setOpen(true);
      })
      .finally(() => setBusy(false));
  };

  const pick = (hit: Hit) => {
    setOpen(false);
    setQ(hit.label);
    onPick?.(hit);
  };

  return (
    <div ref={boxRef} className="relative w-72 max-w-[55vw]">
      <div className="flex items-center gap-2 h-9 px-2.5 rounded-md bg-[#0d0e11]/95 border border-white/10 shadow-lg shadow-black/40 backdrop-blur">
        <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <input
          value={q}
          onChange={(e) => {
            const v = e.target.value;
            setQ(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => run(v), 300);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hits.length > 0) pick(hits[0]);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Search HK address or place…"
          aria-label="Search Hong Kong address or place"
          className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        {busy && <span className="text-[10px] text-muted-foreground">…</span>}
        {q && !busy && (
          <button
            onClick={() => {
              setQ("");
              setHits([]);
              setSearched(false);
              setOpen(false);
              onPick?.(null);
            }}
            aria-label="Clear search"
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-1 bg-[#0d0e11]/95 border border-white/10 rounded-md shadow-xl backdrop-blur overflow-y-auto max-h-64">
          {hits.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-muted-foreground">
              {searched ? "No match — try a street number, building, estate or place name (e.g. 太平山)." : "Searching…"}
            </div>
          ) : (
            hits.map((h, i) => (
              <button
                key={`${h.lng},${h.lat},${i}`}
                onClick={() => pick(h)}
                className="w-full text-left px-3 py-1.5 hover:bg-white/5 border-b border-white/5 last:border-0"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-foreground">{h.label}</span>
                  {h.tag && (
                    <span className="text-[9px] uppercase tracking-wide text-muted-foreground/70">
                      {h.tag}
                    </span>
                  )}
                </div>
                {h.sub && <div className="text-[10px] text-muted-foreground">{h.sub}</div>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/** 2D map search box: HK address / place lookup with MapLibre fly-to. */
export function SearchBox({ onPick }: { onPick?: (hit: Hit | null) => void }) {
  const { current: map } = useMap();
  return (
    <SearchBoxCore
      onPick={(hit) => {
        onPick?.(hit);
        if (hit) {
          map?.getMap()?.flyTo({ center: [hit.lng, hit.lat], zoom: 17, duration: 900 });
        }
      }}
    />
  );
}
