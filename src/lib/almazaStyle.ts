import type { StyleSpecification } from "maplibre-gl";

/** Almaza-like style that avoids hanging TileJSON / heavy OSM vector layers. */
export function buildAlmazaStyle(
  center: [number, number]
): StyleSpecification {
  return {
    version: 8,
    name: "Almaza Indoor",
    center,
    zoom: 17,
    pitch: 26,
    bearing: -87,
    glyphs: "https://api.proximi.fi/fonts/{fontstack}/{range}.pbf",
    sources: {
      osmraster: {
        type: "raster",
        tiles: ["https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"],
        tileSize: 256,
        attribution: "© OpenStreetMap © CARTO",
        maxzoom: 20,
      },
      main: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
      route: {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": "#5a5a5a" },
      },
      {
        id: "osm-raster-fallback",
        type: "raster",
        source: "osmraster",
        paint: { "raster-opacity": 0.55 },
      },
      {
        id: "proximiio-floors",
        type: "fill",
        source: "main",
        filter: [
          "all",
          ["==", ["get", "type"], "floor"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-color": "#d9d9d9",
          "fill-opacity": 0.95,
        },
      },
      {
        id: "proximiio-shop",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "shop"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#00C1D5",
          "fill-extrusion-height": 3,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-shop-booth",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "shop-booth"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#00C1D5",
          "fill-extrusion-height": 2.5,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-dining",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["match", ["get", "type"], ["dining", "dining-booth"], true, false],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#FF8A3D",
          "fill-extrusion-height": 3,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-entertainment",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          [
            "match",
            ["get", "type"],
            ["entertainment", "anchor-entertainment"],
            true,
            false,
          ],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#A78BFA",
          "fill-extrusion-height": 4,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-anchor-shop",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "anchor-shop"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#00A8B8",
          "fill-extrusion-height": 4,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-facilities",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "facilities"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#94A3B8",
          "fill-extrusion-height": 2.5,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-elevator",
        type: "fill-extrusion",
        source: "main",
        filter: [
          "all",
          ["==", ["get", "type"], "elevator"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#64748B",
          "fill-extrusion-height": 2,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "proximiio-parking_bays0",
        type: "fill",
        source: "main",
        filter: [
          "all",
          [
            "match",
            ["get", "type"],
            [
              "parking_bays0",
              "parking_bays-1",
              "parking_bays05",
              "parking_bays15",
            ],
            true,
            false,
          ],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-color": "#CBD5E1",
          "fill-opacity": 0.7,
          "fill-outline-color": "#94A3B8",
        },
      },
      {
        id: "proximiio-pois-icons",
        type: "symbol",
        source: "main",
        minzoom: 16,
        filter: [
          "all",
          ["==", ["get", "type"], "poi"],
          ["==", ["to-number", ["get", "level"]], 0],
          ["has", "amenity"],
        ],
        layout: {
          "icon-image": ["get", "amenity"],
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            16,
            0.25,
            20,
            0.55,
          ],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      {
        id: "proximiio-pois-labels",
        type: "symbol",
        source: "main",
        minzoom: 17,
        filter: [
          "all",
          ["==", ["get", "type"], "poi"],
          ["==", ["to-number", ["get", "level"]], 0],
          ["has", "title"],
        ],
        layout: {
          "text-field": ["get", "title"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            17,
            10,
            20,
            14,
          ],
          "text-font": ["Klokantech Noto Sans Bold"],
          "text-offset": [0, 1.4],
          "text-anchor": "top",
          "text-max-width": 8,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#ffffff",
          "text-halo-color": "#111111",
          "text-halo-width": 1.2,
        },
      },
      {
        id: "proximiio-levelchangers",
        type: "symbol",
        source: "main",
        minzoom: 16,
        filter: [
          "all",
          [
            "match",
            ["get", "type"],
            ["elevator", "escalator"],
            true,
            false,
          ],
          ["==", ["to-number", ["get", "level"]], 0],
          ["has", "amenity"],
        ],
        layout: {
          "icon-image": ["get", "amenity"],
          "icon-size": 0.35,
          "icon-allow-overlap": true,
        },
      },
      {
        id: "proximiio-routing-line-casing",
        type: "line",
        source: "route",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          visibility: "visible",
        },
        paint: {
          "line-color": "#003842",
          "line-width": 12,
          "line-opacity": 0.55,
        },
      },
      {
        id: "proximiio-routing-line-remaining",
        type: "line",
        source: "route",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          visibility: "visible",
        },
        paint: {
          "line-color": "#00C1D5",
          "line-width": 7,
          "line-opacity": 1,
        },
      },
    ],
  };
}
