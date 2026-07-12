import type {
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
} from "maplibre-gl";
import { rasterLevelParam } from "./floors";

const RASTER_URL =
  "https://proximiio-tiles.fra1.cdn.digitaloceanspaces.com/ccal3/{LEVEL}/{z}/{x}/{y}.png";

function patchLevelInFilter(filter: unknown, level: number): unknown {
  if (!Array.isArray(filter)) return filter;
  const out = filter.map((item) => patchLevelInFilter(item, level));

  if (
    out[0] === "==" &&
    Array.isArray(out[1]) &&
    out[1][0] === "to-number" &&
    Array.isArray(out[1][1]) &&
    out[1][1][0] === "get" &&
    out[1][1][1] === "level" &&
    typeof out[2] === "number"
  ) {
    return ["==", out[1], level];
  }

  if (out[0] === "==" && out[1] === "level") {
    return ["==", "level", level];
  }

  return out;
}

export function applyFloorLevel(map: MapLibreMap, level: number): void {
  const style = map.getStyle();
  if (!style?.layers) return;

  for (const layer of style.layers) {
    if (
      !layer.id.startsWith("proximiio-") &&
      !layer.id.startsWith("polygons-") &&
      !layer.id.startsWith("parking_")
    ) {
      continue;
    }
    const filter = "filter" in layer ? layer.filter : undefined;
    if (!filter) continue;
    try {
      const next = patchLevelInFilter(filter, level) as FilterSpecification;
      map.setFilter(layer.id, next);
    } catch {
      // ignore layers that reject filter updates
    }
  }

  ensureRaster(map, level);
}

export function ensureRaster(map: MapLibreMap, level: number): void {
  const tiles = [RASTER_URL.replace("{LEVEL}", rasterLevelParam(level))];

  if (map.getSource("raster-tiles")) {
    if (map.getLayer("raster-tiles")) map.removeLayer("raster-tiles");
    map.removeSource("raster-tiles");
  }

  map.addSource("raster-tiles", {
    type: "raster",
    tiles,
    tileSize: 256,
    minzoom: 12,
    maxzoom: 20,
  });

  const before =
    map.getStyle().layers?.find((l) => l.id.startsWith("proximiio-"))?.id ||
    undefined;

  map.addLayer(
    {
      id: "raster-tiles",
      type: "raster",
      source: "raster-tiles",
      paint: { "raster-opacity": 1 },
    },
    before
  );
}

export function setRouteData(
  map: MapLibreMap,
  data: GeoJSON.FeatureCollection | null
): void {
  const empty: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [],
  };

  if (!map.getSource("route")) {
    map.addSource("route", { type: "geojson", data: empty });
  }

  if (!map.getLayer("proximiio-routing-line-casing")) {
    map.addLayer({
      id: "proximiio-routing-line-casing",
      type: "line",
      source: "route",
      layout: {
        "line-cap": "round",
        "line-join": "round",
      },
      paint: {
        "line-color": "#003842",
        "line-width": 12,
        "line-opacity": 0.55,
      },
    });
  }

  if (!map.getLayer("proximiio-routing-line-remaining")) {
    map.addLayer({
      id: "proximiio-routing-line-remaining",
      type: "line",
      source: "route",
      layout: {
        "line-cap": "round",
        "line-join": "round",
      },
      paint: {
        "line-color": "#00C1D5",
        "line-width": 7,
        "line-opacity": 1,
      },
    });
  }

  // Keep the path above indoor fills / icons
  try {
    map.moveLayer("proximiio-routing-line-casing");
    map.moveLayer("proximiio-routing-line-remaining");
  } catch {
    // ignore if style momentarily unavailable
  }

  const src = map.getSource("route") as GeoJSONSource;
  src.setData(data || empty);
}

export function setHighlight(
  map: MapLibreMap,
  feature: GeoJSON.Feature | null
): void {
  const empty: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [],
  };
  if (!map.getSource("highlight")) {
    map.addSource("highlight", { type: "geojson", data: empty });
    map.addLayer({
      id: "highlight-fill",
      type: "fill-extrusion",
      source: "highlight",
      paint: {
        "fill-extrusion-color": "#FF8A00",
        "fill-extrusion-height": 4,
        "fill-extrusion-opacity": 0.9,
      },
    });
    map.addLayer({
      id: "highlight-point",
      type: "circle",
      source: "highlight",
      filter: ["==", ["geometry-type"], "Point"],
      paint: {
        "circle-radius": 10,
        "circle-color": "#FF8A00",
        "circle-stroke-width": 3,
        "circle-stroke-color": "#fff",
      },
    });
  }
  const src = map.getSource("highlight") as GeoJSONSource;
  src.setData(
    feature ? { type: "FeatureCollection", features: [feature] } : empty
  );
}

export function setEndpoints(
  map: MapLibreMap,
  from: GeoJSON.Feature | null,
  to: GeoJSON.Feature | null
): void {
  const empty: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [],
  };

  if (!map.getSource("endpoints")) {
    map.addSource("endpoints", { type: "geojson", data: empty });
    map.addLayer({
      id: "endpoints-circle",
      type: "circle",
      source: "endpoints",
      paint: {
        "circle-radius": 9,
        "circle-color": [
          "match",
          ["get", "role"],
          "from",
          "#22C55E",
          "to",
          "#EF4444",
          "#FF8A00",
        ],
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
      },
    });
  }

  const features: GeoJSON.Feature[] = [];
  const pointFrom = toPointFeature(from, "from");
  const pointTo = toPointFeature(to, "to");
  if (pointFrom) features.push(pointFrom);
  if (pointTo) features.push(pointTo);

  const src = map.getSource("endpoints") as GeoJSONSource;
  src.setData({ type: "FeatureCollection", features });

  try {
    if (map.getLayer("endpoints-circle")) map.moveLayer("endpoints-circle");
  } catch {
    // ignore
  }
}

function toPointFeature(
  feature: GeoJSON.Feature | null,
  role: string
): GeoJSON.Feature | null {
  if (!feature) return null;
  const g = feature.geometry;
  if (!g) return null;
  let coordinates: [number, number] | null = null;
  if (g.type === "Point") coordinates = g.coordinates as [number, number];
  else if (g.type === "Polygon") {
    const ring = g.coordinates[0];
    let x = 0,
      y = 0;
    for (const c of ring) {
      x += c[0];
      y += c[1];
    }
    coordinates = [x / ring.length, y / ring.length];
  } else if (g.type === "MultiPolygon") {
    const ring = g.coordinates[0]?.[0];
    if (!ring) return null;
    let x = 0,
      y = 0;
    for (const c of ring) {
      x += c[0];
      y += c[1];
    }
    coordinates = [x / ring.length, y / ring.length];
  }
  if (!coordinates) return null;
  return {
    type: "Feature",
    properties: { ...(feature.properties || {}), role },
    geometry: { type: "Point", coordinates },
  };
}

export function setWalkVisuals(
  map: MapLibreMap,
  frame: {
    lng: number;
    lat: number;
    bearing: number;
    trail: [number, number][];
  } | null
): void {
  const empty: GeoJSON.FeatureCollection = {
    type: "FeatureCollection",
    features: [],
  };

  if (!map.getSource("walk-trail")) {
    map.addSource("walk-trail", { type: "geojson", data: empty });
    map.addLayer({
      id: "walk-trail-line",
      type: "line",
      source: "walk-trail",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#7EEAFF",
        "line-width": 8,
        "line-opacity": 0.95,
      },
    });
  }

  if (!map.getSource("walker")) {
    map.addSource("walker", { type: "geojson", data: empty });
    map.addLayer({
      id: "walker-halo",
      type: "circle",
      source: "walker",
      paint: {
        "circle-radius": 16,
        "circle-color": "#00C1D5",
        "circle-opacity": 0.25,
      },
    });
    map.addLayer({
      id: "walker-dot",
      type: "circle",
      source: "walker",
      paint: {
        "circle-radius": 8,
        "circle-color": "#FF8A00",
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
      },
    });
  }

  const trailSrc = map.getSource("walk-trail") as GeoJSONSource;
  const walkerSrc = map.getSource("walker") as GeoJSONSource;

  if (!frame) {
    trailSrc.setData(empty);
    walkerSrc.setData(empty);
    return;
  }

  trailSrc.setData({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates:
            frame.trail.length >= 2
              ? frame.trail
              : [
                  [frame.lng, frame.lat],
                  [frame.lng, frame.lat],
                ],
        },
      },
    ],
  });

  walkerSrc.setData({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { bearing: frame.bearing },
        geometry: {
          type: "Point",
          coordinates: [frame.lng, frame.lat],
        },
      },
    ],
  });
}
