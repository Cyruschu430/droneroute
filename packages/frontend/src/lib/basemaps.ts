/**
 * Keyless basemaps for the Hong Kong build (no Mapbox token).
 *
 * - satellite: Lands Department aerial imagery tiles + transparent place-name
 *   labels (the "true ortho" look, official HK imagery, keyless, CORS *)
 * - street: Lands Department topographic basemap + labels
 * - esri: Esri World Imagery (global fallback, no labels)
 */

export type BasemapId = "satellite" | "street" | "esri";

const LSD = "https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz";
const LANDSD_BASEMAP = `${LSD}/basemap/WGS84/{z}/{x}/{y}.png`;
const LANDSD_IMAGERY = `${LSD}/imagery/WGS84/{z}/{x}/{y}.png`;
const LANDSD_LABELS = `${LSD}/label/hk/en/WGS84/{z}/{x}/{y}.png`;
const ESRI_IMAGERY =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

const LANDSD_ATTRIBUTION = "Map from Lands Department, HKSAR";
const ESRI_ATTRIBUTION = "Imagery © Esri, Maxar, Earthstar Geographics";

function rasterStyle(
  id: string,
  tiles: string[],
  attribution: string,
  background: string,
  labels = true,
): Record<string, unknown> {
  const sources: Record<string, unknown> = {
    [id]: {
      type: "raster",
      tiles,
      tileSize: 256,
      maxzoom: 20,
      attribution,
    },
  };
  const layers: Record<string, unknown>[] = [
    { id: "background", type: "background", paint: { "background-color": background } },
    { id: "basemap", type: "raster", source: id },
  ];
  if (labels) {
    sources["lsd-labels"] = {
      type: "raster",
      tiles: [LANDSD_LABELS],
      tileSize: 256,
      maxzoom: 20,
    };
    layers.push({
      id: "lsd-labels",
      type: "raster",
      source: "lsd-labels",
      paint: { "raster-opacity": 0.9 },
    });
  }
  return { version: 8, sources, layers };
}

export const BASEMAP_STYLES: Record<BasemapId, Record<string, unknown>> = {
  street: rasterStyle("landsd-topo", [LANDSD_BASEMAP], LANDSD_ATTRIBUTION, "#e6e4e0"),
  satellite: rasterStyle("landsd-imagery", [LANDSD_IMAGERY], LANDSD_ATTRIBUTION, "#0b1220"),
  esri: rasterStyle("esri-imagery", [ESRI_IMAGERY], ESRI_ATTRIBUTION, "#0b1220", false),
};

export const BASEMAP_LABELS: Record<BasemapId, string> = {
  satellite: "LandsD Imagery",
  street: "LandsD Topo",
  esri: "Esri Imagery",
};
