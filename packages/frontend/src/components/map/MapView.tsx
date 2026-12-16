import { useCallback, useEffect, useRef, useMemo, useState } from "react";
import Map, {
  Source,
  Layer,
  Popup,
  useMap,
  MapMouseEvent,
} from "react-map-gl/maplibre";
import type { LngLatBoundsLike } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { BASEMAP_STYLES, type BasemapId } from "@/lib/basemaps";
import { LayersPanel } from "./LayersPanel";
import { MeasureWidget } from "./MeasureWidget";
import { SearchBox, SearchBoxCore } from "./SearchBox";
import { Open3DScene } from "./Open3DScene";
import { useConfigStore } from "@/store/configStore";
import { useMissionStore } from "@/store/missionStore";
import { usePreferencesStore } from "@/store/preferencesStore";
import { getObstacleWarnings } from "@/lib/geo";
import { WaypointMarker } from "./WaypointMarker";
import { PoiMarker } from "./PoiMarker";
import { MapToolbar } from "./MapToolbar";
import { TemplateDrawHandler } from "./TemplateDrawHandler";
import { PencilDrawHandler } from "./PencilDrawHandler";
import { CorridorDrawHandler } from "./CorridorDrawHandler";
import { ObstacleDrawHandler } from "./ObstacleDrawHandler";
import { ObstaclePolygon } from "./ObstaclePolygon";
import { AirspaceOverlay } from "./AirspaceOverlay";
import { CameraFrustum } from "./CameraFrustum";

/**
 * Automatically fits the map to show all waypoints when a mission is loaded.
 * Triggers when waypoints go from 0 to N (N >= 2).
 */
function FitBoundsOnLoad() {
  const { current: map } = useMap();
  const waypoints = useMissionStore((s) => s.waypoints);
  const pois = useMissionStore((s) => s.pois);
  const obstacles = useMissionStore((s) => s.obstacles);
  const prevCountRef = useRef(0);

  useEffect(() => {
    const wasEmpty = prevCountRef.current === 0;
    prevCountRef.current = waypoints.length;
    if (!wasEmpty || waypoints.length < 2 || !map) return;

    const allPoints = [
      ...waypoints.map((wp) => [wp.longitude, wp.latitude] as [number, number]),
      ...pois.map((p) => [p.longitude, p.latitude] as [number, number]),
      ...obstacles.flatMap((o) =>
        o.vertices.map((v) => [v[1], v[0]] as [number, number]),
      ),
    ];

    if (allPoints.length === 0) return;

    let minLng = Infinity,
      maxLng = -Infinity,
      minLat = Infinity,
      maxLat = -Infinity;
    for (const [lng, lat] of allPoints) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }

    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ] as LngLatBoundsLike,
      { padding: 50, maxZoom: 16 },
    );
  }, [waypoints, pois, obstacles, map]);

  return null;
}

/** GeoJSON source + layer for the flight path polyline segments (3D with altitude) */
function FlightPath({ is3D }: { is3D: boolean }) {
  const waypoints = useMissionStore((s) => s.waypoints);
  const obstacles = useMissionStore((s) => s.obstacles);

  const warnings = useMemo(
    () => getObstacleWarnings(waypoints, obstacles),
    [waypoints, obstacles],
  );

  const warningSegments = useMemo(() => {
    const set = new Set<number>();
    for (const w of warnings) {
      if (w.type === "crosses") set.add(w.waypointIndex);
    }
    return set;
  }, [warnings]);

  // 3D flight path segments (elevated)
  const geojson = useMemo(() => {
    if (waypoints.length < 2) return null;
    const features = waypoints.slice(0, -1).map((wp, i) => {
      const next = waypoints[i + 1];
      return {
        type: "Feature" as const,
        properties: {
          color: warningSegments.has(wp.index) ? "#ef4444" : "#3b82f6",
          zStart: wp.height,
          zEnd: next.height,
        },
        geometry: {
          type: "LineString" as const,
          coordinates: [
            [wp.longitude, wp.latitude],
            [next.longitude, next.latitude],
          ],
        },
      };
    });
    return { type: "FeatureCollection" as const, features };
  }, [waypoints, warningSegments]);

  // Vertical dashed lines from ground to waypoint height
  // Use a tiny offset so the line has non-zero length (required for line-progress)
  const polesGeojson = useMemo(() => {
    if (waypoints.length === 0) return null;
    const features = waypoints.map((wp) => ({
      type: "Feature" as const,
      properties: { height: wp.height },
      geometry: {
        type: "LineString" as const,
        coordinates: [
          [wp.longitude, wp.latitude],
          [wp.longitude + 1e-8, wp.latitude + 1e-8],
        ],
      },
    }));
    return { type: "FeatureCollection" as const, features };
  }, [waypoints]);

  // Ground shadow path (single continuous line at ground level)
  const groundPathGeojson = useMemo(() => {
    if (waypoints.length < 2) return null;
    return {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "LineString" as const,
        coordinates: waypoints.map((wp) => [wp.longitude, wp.latitude]),
      },
    };
  }, [waypoints]);

  if (!geojson) return null;

  return (
    <>
      {/* Ground shadow line (3D only) */}
      {is3D && groundPathGeojson && (
        <Source id="flight-path-ground" type="geojson" data={groundPathGeojson}>
          <Layer
            id="flight-path-ground-line"
            type="line"
            paint={{
              "line-color": "#94a3b8",
              "line-width": 1.5,
              "line-opacity": 0.3,
            }}
            layout={{
              "line-cap": "round",
              "line-join": "round",
            }}
          />
        </Source>
      )}

      {/* Flight path lines — elevated in 3D, flat in 2D */}
      <Source id="flight-path" type="geojson" data={geojson} lineMetrics={true}>
        <Layer
          id="flight-path-line"
          type="line"
          paint={{
            "line-color": ["get", "color"],
            "line-width": 3,
            "line-opacity": 0.9,
            "line-dasharray": [2, 1.2],
          }}
          layout={
            is3D
              ? ({
                  "line-cap": "round",
                  "line-join": "round",
                  "line-z-offset": [
                    "interpolate",
                    ["linear"],
                    ["line-progress"],
                    0,
                    ["get", "zStart"],
                    1,
                    ["get", "zEnd"],
                  ],
                } as any)
              : {
                  "line-cap": "round",
                  "line-join": "round",
                }
          }
        />
      </Source>

      {/* Vertical dashed lines from ground to waypoint altitude (3D only) */}
      {is3D && polesGeojson && (
        <Source
          id="wp-poles"
          type="geojson"
          data={polesGeojson}
          lineMetrics={true}
        >
          <Layer
            id="wp-poles-layer"
            type="line"
            paint={{
              "line-color": "#94a3b8",
              "line-width": 1,
              "line-opacity": 0.5,
              "line-dasharray": [2, 2],
            }}
            layout={
              {
                "line-z-offset": [
                  "interpolate",
                  ["linear"],
                  ["line-progress"],
                  0,
                  0,
                  1,
                  ["get", "height"],
                ],
              } as any
            }
          />
        </Source>
      )}
    </>
  );
}

/** Dotted lines from waypoints to their referenced POI */
function PoiPointingLines({ is3D }: { is3D: boolean }) {
  const waypoints = useMissionStore((s) => s.waypoints);
  const pois = useMissionStore((s) => s.pois);

  const geojson = useMemo(() => {
    const features: any[] = [];
    for (const wp of waypoints) {
      if (wp.headingMode === "towardPOI" && wp.poiId) {
        const poi = pois.find((p) => p.id === wp.poiId);
        if (poi) {
          features.push({
            type: "Feature",
            properties: {
              color: "#4ade80",
              width: 3,
              opacity: 0.8,
              zStart: wp.height,
              zEnd: poi.height,
            },
            geometry: {
              type: "LineString",
              coordinates: [
                [wp.longitude, wp.latitude],
                [poi.longitude, poi.latitude],
              ],
            },
          });
        }
      }
    }
    return { type: "FeatureCollection" as const, features };
  }, [waypoints, pois]);

  if (geojson.features.length === 0) return null;

  return (
    <Source id="poi-pointing-lines" type="geojson" data={geojson} lineMetrics>
      <Layer
        id="poi-pointing-lines-layer"
        type="line"
        paint={{
          "line-color": ["get", "color"],
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
        }}
        layout={
          is3D
            ? ({
                "line-z-offset": [
                  "interpolate",
                  ["linear"],
                  ["line-progress"],
                  0,
                  ["get", "zStart"],
                  1,
                  ["get", "zEnd"],
                ],
              } as any)
            : {}
        }
      />
    </Source>
  );
}

export function MapView() {
  const defaultMapView = useConfigStore((s) => s.defaultMapView);
  const waypoints = useMissionStore((s) => s.waypoints);
  const pois = useMissionStore((s) => s.pois);
  const obstacles = useMissionStore((s) => s.obstacles);
  const isAddingWaypoint = useMissionStore((s) => s.isAddingWaypoint);
  const isAddingPoi = useMissionStore((s) => s.isAddingPoi);
  const isDrawingObstacle = useMissionStore((s) => s.isDrawingObstacle);
  const templateMode = useMissionStore((s) => s.templateMode);
  const selectedWaypointIndices = useMissionStore(
    (s) => s.selectedWaypointIndices,
  );
  const addWaypoint = useMissionStore((s) => s.addWaypoint);
  // Dense survey grids can be 200+ waypoints — decimate markers (selected
  // waypoints are always kept) so the map stays readable. ponytail: 300 is
  // arbitrary; raise if markers matter more than frame rate.
  const visibleWaypoints = useMemo(() => {
    if (waypoints.length <= 300) return waypoints;
    const step = Math.ceil(waypoints.length / 300);
    return waypoints.filter(
      (wp, i) => i % step === 0 || selectedWaypointIndices.has(wp.index),
    );
  }, [waypoints, selectedWaypointIndices]);
  const addPoi = useMissionStore((s) => s.addPoi);
  const addObstacle = useMissionStore((s) => s.addObstacle);
  const vizPrefs = usePreferencesStore((s) => s.preferences?.visualization);
  const [basemap, setBasemap] = useState<BasemapId>(
    vizPrefs?.mapStyle === "street" ? "street" : "satellite",
  );
  // 3D = LandsD 3D Visualisation Map (Open3Dhk) + route, not a pitched
  // MapLibre view. Default 2D.
  const [is3D, setIs3D] = useState(false);
  const [searchPin, setSearchPin] = useState<{ lng: number; lat: number } | null>(null);
  const [flyTarget, setFlyTarget] = useState<{
    lng: number;
    lat: number;
    seq: number;
  } | null>(null);
  const open3dConfigured = useConfigStore((s) => s.open3dTilesetUrl);

  const cursorClass =
    templateMode === "pencil"
      ? "map-tool-pencil"
      : templateMode
        ? "map-tool-template"
        : isDrawingObstacle
          ? "map-tool-obstacle"
          : isAddingWaypoint
            ? "map-tool-waypoint"
            : isAddingPoi
              ? "map-tool-poi"
              : "";

  const handleClick = useCallback(
    (e: MapMouseEvent) => {
      if (templateMode || isDrawingObstacle) return;
      if (isAddingWaypoint) {
        addWaypoint(e.lngLat.lat, e.lngLat.lng);
        return;
      }
      if (isAddingPoi) {
        addPoi(e.lngLat.lat, e.lngLat.lng);
      }
    },
    [
      isAddingWaypoint,
      isAddingPoi,
      templateMode,
      isDrawingObstacle,
      addWaypoint,
      addPoi,
    ],
  );

  const cursor =
    templateMode || isDrawingObstacle || isAddingWaypoint || isAddingPoi
      ? "crosshair"
      : "grab";

  return (
    <div className={`relative h-full w-full ${cursorClass}`}>
      <Map
        initialViewState={{
          longitude: defaultMapView.longitude,
          latitude: defaultMapView.latitude,
          zoom: defaultMapView.zoom,
          pitch: 0,
        }}
        style={{ width: "100%", height: "100%" }}
        mapStyle={BASEMAP_STYLES[basemap] as any}
        cursor={cursor}
        onClick={handleClick}
        doubleClickZoom={false}
        id="main-map"
      >
        <FitBoundsOnLoad />
        <FlightPath is3D={false} />
        <PoiPointingLines is3D={false} />
        <TemplateDrawHandler />
        <PencilDrawHandler />
        <CorridorDrawHandler />
        <ObstacleDrawHandler />
        <AirspaceOverlay />
        {obstacles.map((obstacle) => (
          <ObstaclePolygon key={obstacle.id} obstacle={obstacle} />
        ))}
        {visibleWaypoints.map((wp) => (
          <WaypointMarker key={wp.index} waypoint={wp} is3D={false} />
        ))}
        {selectedWaypointIndices.size === 1 &&
          (() => {
            const idx = [...selectedWaypointIndices][0];
            const wp = waypoints.find((w) => w.index === idx);
            return wp ? (
              <CameraFrustum waypoint={wp} pois={pois} is3D={false} />
            ) : null;
          })()}
        {pois.map((poi) => (
          <PoiMarker key={poi.id} poi={poi} is3D={false} />
        ))}

        {!is3D && (
          <>
            <div data-tour="search" className="absolute top-4 left-[6.75rem] z-20 flex items-start gap-2">
              <SearchBox
                onPick={(hit) => setSearchPin(hit ? { lng: hit.lng, lat: hit.lat } : null)}
              />
              <LayersPanel basemap={basemap} onBasemapChange={setBasemap} />
            </div>
            <MeasureWidget />
            {searchPin && (
              <Source
                id="search-pin"
                type="geojson"
                data={{
                  type: "Feature",
                  properties: {},
                  geometry: { type: "Point", coordinates: [searchPin.lng, searchPin.lat] },
                }}
              >
                <Layer
                  id="search-pin-halo"
                  type="circle"
                  paint={{
                    "circle-radius": 12,
                    "circle-color": "#5e6ad2",
                    "circle-opacity": 0.2,
                    "circle-stroke-color": "#5e6ad2",
                    "circle-stroke-width": 1,
                  }}
                />
                <Layer
                  id="search-pin-dot"
                  type="circle"
                  paint={{ "circle-radius": 4, "circle-color": "#5e6ad2" }}
                />
              </Source>
            )}
          </>
        )}
      </Map>

      {is3D && <Open3DScene flyTarget={flyTarget} searchPin={searchPin} />}

      {/* 3D search overlay: place/address lookup flies the Cesium camera */}
      {is3D && (
        <div data-tour="search" className="absolute top-4 left-[6.75rem] z-30 flex items-start gap-2">
          <SearchBoxCore
            onPick={(hit) => {
              if (hit) {
                setSearchPin({ lng: hit.lng, lat: hit.lat });
                setFlyTarget({ lng: hit.lng, lat: hit.lat, seq: Date.now() });
              } else {
                setSearchPin(null);
              }
            }}
          />
        </div>
      )}

      {/* 2D / 3D reference toggle — top-left corner */}
      <div data-tour="toggle" className="absolute top-4 left-4 z-30 flex items-center rounded-md overflow-hidden border border-white/10 shadow-lg shadow-black/40 backdrop-blur bg-[#0b0c0e]/95">
        <button
          className={`px-3 h-8 text-xs ${!is3D ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}
          onClick={() => setIs3D(false)}
        >
          2D
        </button>
        <button
          className={`px-3 h-8 text-xs ${is3D ? "bg-primary text-primary-foreground font-medium" : "text-muted-foreground hover:text-foreground"}`}
          onClick={() => setIs3D(true)}
          title="LandsD 3D Visualisation Map — non-textured models (Open3Dhk)"
          disabled={!open3dConfigured}
          style={!open3dConfigured ? { opacity: 0.4, cursor: "not-allowed" } : undefined}
        >
          3D
        </button>
      </div>

      {!is3D && <MapToolbar />}
    </div>
  );
}
