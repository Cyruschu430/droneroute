import { Source, Layer, Marker } from "react-map-gl/maplibre";
import type { Obstacle } from "@droneroute/shared";
import { useMissionStore } from "@/store/missionStore";
import { useMemo } from "react";

interface ObstaclePolygonProps {
  obstacle: Obstacle;
}

export function ObstaclePolygon({ obstacle }: ObstaclePolygonProps) {
  const selectedObstacleId = useMissionStore((s) => s.selectedObstacleId);
  const moveObstacleVertex = useMissionStore((s) => s.moveObstacleVertex);
  const addObstacleVertex = useMissionStore((s) => s.addObstacleVertex);
  const removeObstacleVertex = useMissionStore((s) => s.removeObstacleVertex);

  const isSelected = selectedObstacleId === obstacle.id;

  // GeoJSON for the polygon fill + outline
  const geojson = useMemo(() => {
    // Mapbox polygons: [lng, lat], ring must be closed
    const ring = [
      ...obstacle.vertices.map(([lat, lng]) => [lng, lat]),
      [obstacle.vertices[0][1], obstacle.vertices[0][0]],
    ];
    return {
      type: "Feature" as const,
      properties: {},
      geometry: {
        type: "Polygon" as const,
        coordinates: [ring],
      },
    };
  }, [obstacle.vertices]);

  // Midpoints between consecutive vertices
  const midpoints = useMemo(() => {
    if (!isSelected || obstacle.vertices.length < 2) return [];
    return obstacle.vertices.map((curr, i) => {
      const next = obstacle.vertices[(i + 1) % obstacle.vertices.length];
      return [(curr[0] + next[0]) / 2, (curr[1] + next[1]) / 2] as [
        number,
        number,
      ];
    });
  }, [isSelected, obstacle.vertices]);

  const sourceId = `obstacle-${obstacle.id}`;
  const label = (obstacle.description?.trim() || obstacle.name || "").slice(0, 60);
  const centroid = useMemo(() => {
    if (obstacle.vertices.length === 0) return null;
    const n = obstacle.vertices.length;
    return [
      obstacle.vertices.reduce((a, v) => a + v[0], 0) / n,
      obstacle.vertices.reduce((a, v) => a + v[1], 0) / n,
    ] as [number, number];
  }, [obstacle.vertices]);

  return (
    <>
      <Source id={sourceId} type="geojson" data={geojson}>
        <Layer
          id={`${sourceId}-fill`}
          type="fill"
          paint={{
            "fill-color": "#ef4444",
            "fill-opacity": isSelected ? 0.2 : 0.12,
          }}
          // onClick doesn't exist on Layer; we handle via map click interactivity
        />
        <Layer
          id={`${sourceId}-outline`}
          type="line"
          paint={{
            "line-color": "#ef4444",
            "line-width": isSelected ? 3 : 2,
            "line-opacity": isSelected ? 1 : 0.7,
          }}
        />
      </Source>

      {/* Label with dark halo so it stays readable on any basemap */}
      {label && centroid && (
        <Marker
          longitude={centroid[1]}
          latitude={centroid[0]}
          anchor="center"
          style={{ pointerEvents: "none" }}
        >
          <div
            style={{
              color: "#fff",
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: 0.2,
              whiteSpace: "nowrap",
              maxWidth: 220,
              overflow: "hidden",
              textOverflow: "ellipsis",
              textShadow:
                "0 0 3px #000, 0 0 6px #000, 1px 1px 2px #000, -1px -1px 2px #000",
            }}
          >
            {label}
          </div>
        </Marker>
      )}

      {/* Vertex handles (draggable markers when selected) */}
      {isSelected &&
        obstacle.vertices.map((pos, i) => (
          <Marker
            key={`obs-v-${obstacle.id}-${i}`}
            longitude={pos[1]}
            latitude={pos[0]}
            anchor="center"
            draggable
            onDragEnd={(e) => {
              moveObstacleVertex(obstacle.id, i, e.lngLat.lat, e.lngLat.lng);
            }}
          >
            <div
              onContextMenu={(e) => {
                e.preventDefault();
                if (obstacle.vertices.length > 3) {
                  removeObstacleVertex(obstacle.id, i);
                }
              }}
              style={{
                width: 12,
                height: 12,
                borderRadius: "50%",
                background: "#fff",
                border: "2px solid #ef4444",
                cursor: "move",
              }}
            />
          </Marker>
        ))}

      {/* Midpoint handles (click to insert vertex) */}
      {isSelected &&
        midpoints.map((pos, i) => (
          <Marker
            key={`obs-mid-${obstacle.id}-${i}`}
            longitude={pos[1]}
            latitude={pos[0]}
            anchor="center"
          >
            <div
              onClick={(e) => {
                e.stopPropagation();
                addObstacleVertex(obstacle.id, i, pos[0], pos[1]);
              }}
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: "#fecaca",
                border: "1px solid #ef4444",
                cursor: "pointer",
                opacity: 0.7,
              }}
            />
          </Marker>
        ))}
    </>
  );
}
