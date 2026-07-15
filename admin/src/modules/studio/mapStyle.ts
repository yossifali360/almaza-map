import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl'
import { raiseLogoLayers } from './logos'

export const emptyFc = (): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [],
})

export const EXISTING_LAYER_IDS = [
  'existing-fill',
  'existing-outline',
  'existing-dead-zone-border',
  'existing-elevator',
  'existing-changer-base',
  'level-changer-steps-fill',
  'existing-line',
  'existing-line-hit',
  'existing-point',
  'existing-point-hit',
] as const

export function raiseExistingLayers(map: MapLibreMap) {
  // After map.remove() or before style is ready, MapLibre's style is undefined
  // and getLayer() throws — ignore those frames.
  try {
    if (!map.getStyle()) return
  } catch {
    return
  }
  for (const id of EXISTING_LAYER_IDS) {
    try {
      if (map.getLayer(id)) map.moveLayer(id)
    } catch {
      /* ignore */
    }
  }
  raiseLogoLayers(map)
}

/** MapLibre style for Map Studio (dark basemap + authored features). */
export function buildStudioMapStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'],
        tileSize: 256,
      },
      existing: { type: 'geojson', data: emptyFc(), promoteId: 'id' },
      'level-changer-steps': { type: 'geojson', data: emptyFc() },
      'curve-preview': { type: 'geojson', data: emptyFc() },
      'curve-handles': { type: 'geojson', data: emptyFc() },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#5a5a5a' } },
      { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 0.7 } },
      {
        id: 'existing-fill',
        type: 'fill',
        source: 'existing',
        filter: [
          'all',
          ['==', ['geometry-type'], 'Polygon'],
          ['!=', ['get', 'type'], 'walkable'],
          [
            '!',
            [
              'match',
              ['get', 'type'],
              ['elevator', 'escalator', 'stairs'],
              true,
              false,
            ],
          ],
        ],
        paint: {
          'fill-color': [
            'match',
            ['get', 'type'],
            'dead-zone',
            '#0A0A0A',
            ['coalesce', ['get', 'color'], '#00C1D5'],
          ],
          'fill-opacity': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            0.85,
            [
              'match',
              ['get', 'type'],
              'dead-zone',
              0.95,
              0.45,
            ],
          ],
        },
      },
      {
        id: 'existing-dead-zone-border',
        type: 'line',
        source: 'existing',
        filter: [
          'all',
          ['==', ['geometry-type'], 'Polygon'],
          ['==', ['get', 'type'], 'dead-zone'],
        ],
        paint: {
          'line-color': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            '#ffffff',
            '#71717A',
          ],
          'line-width': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            2.5,
            1.75,
          ],
        },
      },
      {
        id: 'existing-changer-base',
        type: 'fill',
        source: 'existing',
        filter: [
          'all',
          ['==', ['geometry-type'], 'Polygon'],
          [
            'match',
            ['get', 'type'],
            ['elevator', 'escalator', 'stairs'],
            true,
            false,
          ],
        ],
        paint: {
          'fill-color': '#64748B',
          'fill-opacity': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            0.55,
            0.35,
          ],
        },
      },
      {
        id: 'existing-elevator',
        type: 'fill-extrusion',
        source: 'existing',
        filter: [
          'all',
          ['==', ['geometry-type'], 'Polygon'],
          ['==', ['get', 'type'], 'elevator'],
        ],
        paint: {
          'fill-extrusion-color': '#64748B',
          'fill-extrusion-height': 2.4,
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.95,
        },
      },
      {
        id: 'level-changer-steps-fill',
        type: 'fill-extrusion',
        source: 'level-changer-steps',
        paint: {
          'fill-extrusion-color': ['coalesce', ['get', 'color'], '#64748B'],
          'fill-extrusion-base': ['get', 'extrusion_base'],
          'fill-extrusion-height': ['get', 'extrusion_height'],
          'fill-extrusion-opacity': 0.95,
        },
      },
      {
        id: 'existing-outline',
        type: 'line',
        source: 'existing',
        filter: [
          'all',
          ['==', ['geometry-type'], 'Polygon'],
          ['!=', ['get', 'type'], 'walkable'],
          ['!=', ['get', 'type'], 'dead-zone'],
        ],
        paint: {
          'line-color': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            '#ffffff',
            [
              'match',
              ['get', 'type'],
              ['elevator', 'escalator', 'stairs'],
              '#94A3B8',
              ['coalesce', ['get', 'color'], '#00C1D5'],
            ],
          ],
          'line-width': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            3,
            1.25,
          ],
        },
      },
      {
        id: 'existing-line',
        type: 'line',
        source: 'existing',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: {
          'line-color': [
            'case',
            [
              'any',
              ['==', ['get', 'class'], 'path'],
              ['==', ['get', 'type'], 'path-network'],
              ['==', ['get', 'type'], 'routing'],
            ],
            '#00C1D5',
            ['coalesce', ['get', 'color'], '#fbbf24'],
          ],
          'line-width': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            5,
            3,
          ],
          'line-dasharray': [2, 1.25],
          'line-opacity': 0.9,
        },
      },
      {
        id: 'existing-line-hit',
        type: 'line',
        source: 'existing',
        filter: ['==', ['geometry-type'], 'LineString'],
        paint: { 'line-color': '#00C1D5', 'line-width': 16, 'line-opacity': 0 },
      },
      {
        id: 'existing-point',
        type: 'circle',
        source: 'existing',
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            9,
            ['==', ['get', 'type'], 'gate'],
            7,
            6,
          ],
          'circle-color': [
            'case',
            ['==', ['get', 'type'], 'gate'],
            '#22c55e',
            ['coalesce', ['get', 'color'], '#a78bfa'],
          ],
          'circle-stroke-color': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            '#ffffff',
            '#ffffff',
          ],
          'circle-stroke-width': [
            'case',
            ['boolean', ['feature-state', 'selected'], false],
            3,
            2,
          ],
        },
      },
      {
        id: 'existing-point-hit',
        type: 'circle',
        source: 'existing',
        filter: ['==', ['get', 'type'], 'gate'],
        paint: {
          'circle-radius': 16,
          'circle-opacity': 0,
        },
      },
      {
        id: 'curve-preview-line',
        type: 'line',
        source: 'curve-preview',
        paint: { 'line-color': '#00C1D5', 'line-width': 2.5, 'line-dasharray': [1.5, 1.5] },
      },
      {
        id: 'curve-handle-arms',
        type: 'line',
        source: 'curve-handles',
        filter: ['==', ['get', 'kind'], 'arm'],
        paint: { 'line-color': '#fbb03b', 'line-width': 1.25 },
      },
      {
        id: 'curve-anchors',
        type: 'circle',
        source: 'curve-handles',
        filter: ['==', ['get', 'kind'], 'anchor'],
        paint: {
          'circle-radius': ['case', ['==', ['get', 'closeTarget'], 1], 6, 5],
          'circle-color': ['case', ['==', ['get', 'closeTarget'], 1], '#00C1D5', '#fff'],
          'circle-stroke-color': ['case', ['==', ['get', 'closeTarget'], 1], '#fff', '#fbb03b'],
          'circle-stroke-width': ['case', ['==', ['get', 'closeTarget'], 1], 2.5, 2],
        },
      },
      {
        id: 'curve-knobs',
        type: 'circle',
        source: 'curve-handles',
        filter: ['==', ['get', 'kind'], 'knob'],
        paint: {
          'circle-radius': 4,
          'circle-color': '#fbb03b',
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 1.5,
        },
      },
    ],
  }
}
