/**
 * Keyless basemaps for the Hong Kong build (no Mapbox token).
 *
 * - street: Lands Department 2D basemap with labels (WGS84 XYZ, Web-Mercator
 *   tiles — the "WGS84" in the path is the datum, not the tile grid)
 * - satellite: Esri World Imagery (attribution kept, as required)
 */

export type BasemapId = "street" | "satellite";

const LANDSD_TILES =
  "https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/basemap/WGS84/{z}/{x}/{y}.png";
const ESRI_IMAGERY_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

function rasterStyle(
  id: string,
  tiles: string[],
  attribution: string,
  background: string,
): Record<string, unknown> {
  return {
    version: 8,
    sources: {
      [id]: {
        type: "raster",
        tiles,
        tileSize: 256,
        maxzoom: 20,
        attribution,
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": background },
      },
      {
        id: "basemap",
        type: "raster",
        source: id,
      },
    ],
  };
}

export const BASEMAP_STYLES: Record<BasemapId, Record<string, unknown>> = {
  street: rasterStyle(
    "landsd",
    [LANDSD_TILES],
    "Map data © Lands Department, HKSAR",
    "#e6e4e0",
  ),
  satellite: rasterStyle(
    "esri-imagery",
    [ESRI_IMAGERY_TILES],
    "Imagery © Esri, Maxar, Earthstar Geographics",
    "#0b1220",
  ),
};
