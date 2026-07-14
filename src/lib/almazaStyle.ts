import type {
  DataDrivenPropertyValueSpecification,
  ExpressionSpecification,
  FilterSpecification,
  LineLayerSpecification,
  StyleSpecification,
} from "maplibre-gl";
import { mapShowCorridors, mapShowGates } from "./mapEnv";

const SELECTED_COLOR = "#FF8A00";
const SELECTED_BOOST_M = 2.4;

function selectedHeight(
  base: number
): DataDrivenPropertyValueSpecification<number> {
  return [
    "case",
    ["boolean", ["feature-state", "selected"], false],
    base + SELECTED_BOOST_M,
    base,
  ];
}

function selectedColor(
  fallback: string
): DataDrivenPropertyValueSpecification<string> {
  return [
    "case",
    ["boolean", ["feature-state", "selected"], false],
    SELECTED_COLOR,
    ["coalesce", ["get", "color"], fallback],
  ] as ExpressionSpecification;
}

const PATH_CORRIDOR_FILTER: FilterSpecification = [
  "all",
  [
    "any",
    ["==", ["get", "class"], "path"],
    ["==", ["get", "type"], "path-network"],
    ["==", ["get", "type"], "routing"],
  ],
  ["==", ["to-number", ["get", "level"]], 0],
];

/** Almaza-like style that avoids hanging TileJSON / heavy OSM vector layers. */
export function buildAlmazaStyle(
  center: [number, number]
): StyleSpecification {
  const corridorPreview: LineLayerSpecification[] = mapShowCorridors()
    ? [
        {
          id: "mall-path-network",
          type: "line",
          source: "main",
          minzoom: 15,
          filter: PATH_CORRIDOR_FILTER,
          layout: {
            "line-cap": "round",
            "line-join": "round",
          },
          paint: {
            "line-color": "#94A3B8",
            "line-width": 2.5,
            "line-opacity": 0.45,
            "line-dasharray": [2, 1.5],
          },
        },
      ]
    : [];

  return {
    version: 8,
    name: "Almaza Indoor",
    center,
    zoom: 17,
    pitch: 26,
    bearing: -87,
    // Served from repo `public/fonts` (Noto Sans Bold/Regular glyph PBFs)
    glyphs: "/fonts/{fontstack}/{range}.pbf",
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
        promoteId: "id",
      },
      "level-changer-steps": {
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
        id: "mall-floors",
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
      // Dead zones as short extrusions under units so shops/facilities occlude them in 3D
      {
        id: "mall-dead-zone",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "dead-zone"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": "#0A0A0A",
          "fill-extrusion-height": 0.12,
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-dead-zone-border",
        type: "line",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "dead-zone"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "line-color": "#71717A",
          "line-width": 2,
          "line-opacity": 1,
        },
      },
      {
        id: "mall-dead-zone-label",
        type: "symbol",
        source: "main",
        minzoom: 16,
        filter: [
          "all",
          ["==", ["get", "type"], "dead-zone"],
          ["==", ["to-number", ["get", "level"]], 0],
          ["has", "title"],
        ],
        layout: {
          "text-field": ["get", "title"],
          "text-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            16,
            11,
            20,
            15,
          ],
          "text-font": ["Noto Sans Bold"],
          "text-max-width": 10,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#A1A1AA",
          "text-halo-color": "#09090B",
          "text-halo-width": 1.4,
        },
      },
      {
        id: "mall-shop",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "shop"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": selectedColor("#00C1D5"),
          "fill-extrusion-height": selectedHeight(3),
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-shop-booth",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "shop-booth"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": selectedColor("#00C1D5"),
          "fill-extrusion-height": selectedHeight(2.5),
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-dining",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["match", ["get", "type"], ["dining", "dining-booth"], true, false],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": selectedColor("#FF8A3D"),
          "fill-extrusion-height": selectedHeight(3),
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-entertainment",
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
          "fill-extrusion-color": selectedColor("#A78BFA"),
          "fill-extrusion-height": selectedHeight(4),
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-anchor-shop",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "anchor-shop"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": selectedColor("#00A8B8"),
          "fill-extrusion-height": selectedHeight(4),
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-facilities",
        type: "fill-extrusion",
        source: "main",
        minzoom: 15,
        filter: [
          "all",
          ["==", ["get", "type"], "facilities"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": selectedColor("#94A3B8"),
          "fill-extrusion-height": selectedHeight(2.5),
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-elevator",
        type: "fill-extrusion",
        source: "main",
        filter: [
          "all",
          ["==", ["get", "type"], "elevator"],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-extrusion-color": [
            "case",
            ["boolean", ["feature-state", "selected"], false],
            SELECTED_COLOR,
            "#64748B",
          ],
          "fill-extrusion-height": selectedHeight(2.4),
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 1,
        },
      },
      {
        // Footprint under steps (subtle) so empty escalator/stairs still select
        id: "mall-escalator-stairs-base",
        type: "fill",
        source: "main",
        filter: [
          "all",
          [
            "match",
            ["get", "type"],
            ["escalator", "stairs"],
            true,
            false,
          ],
          ["==", ["to-number", ["get", "level"]], 0],
        ],
        paint: {
          "fill-color": "#64748B",
          "fill-opacity": 0.35,
        },
      },
      {
        id: "mall-level-changer-steps",
        type: "fill-extrusion",
        source: "level-changer-steps",
        filter: ["==", ["to-number", ["get", "level"]], 0],
        paint: {
          "fill-extrusion-color": [
            "coalesce",
            ["get", "color"],
            "#64748B",
          ],
          "fill-extrusion-base": ["get", "extrusion_base"],
          "fill-extrusion-height": ["get", "extrusion_height"],
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "mall-parking_bays0",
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
          "fill-color": ["coalesce", ["get", "color"], "#CBD5E1"],
          "fill-opacity": 0.7,
          "fill-outline-color": "#94A3B8",
        },
      },
      {
        id: "mall-pois-icons",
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
        id: "mall-pois-labels",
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
          "text-font": ["Noto Sans Bold"],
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
        id: "mall-levelchangers",
        type: "symbol",
        source: "main",
        minzoom: 16,
        filter: [
          "all",
          [
            "match",
            ["get", "type"],
            ["elevator", "escalator", "stairs"],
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
      ...corridorPreview,
      ...(mapShowGates()
        ? [
            {
              id: "mall-gates",
              type: "circle" as const,
              source: "main",
              minzoom: 16,
              filter: [
                "all",
                ["==", ["get", "type"], "gate"],
                ["==", ["to-number", ["get", "level"]], 0],
              ] as FilterSpecification,
              paint: {
                "circle-radius": 4.5,
                "circle-color": "#22c55e",
                "circle-stroke-color": "#ffffff",
                "circle-stroke-width": 1.5,
                "circle-opacity": 0.95,
              },
            },
          ]
        : []),
      {
        id: "mall-routing-line-casing",
        type: "line",
        source: "route",
        filter: [
          "all",
          ["==", ["geometry-type"], "LineString"],
          ["==", ["to-number", ["get", "level"]], 0],
        ] as FilterSpecification,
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
        id: "mall-routing-line-remaining",
        type: "line",
        source: "route",
        filter: [
          "all",
          ["==", ["geometry-type"], "LineString"],
          ["==", ["to-number", ["get", "level"]], 0],
        ] as FilterSpecification,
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
      {
        id: "mall-routing-changer",
        type: "circle",
        source: "route",
        filter: [
          "all",
          ["==", ["geometry-type"], "Point"],
          ["==", ["get", "type"], "route-changer"],
          ["==", ["to-number", ["get", "level"]], 0],
        ] as FilterSpecification,
        paint: {
          "circle-radius": 10,
          "circle-color": "#fbb03b",
          "circle-stroke-width": 3,
          "circle-stroke-color": "#ffffff",
        },
      },
    ],
  };
}
