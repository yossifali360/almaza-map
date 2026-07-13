import { useQuery } from '@tanstack/react-query'
import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef, useState } from 'react'
import {
  TerraDraw,
  TerraDrawPointMode,
  TerraDrawPolygonMode,
  TerraDrawLineStringMode,
  TerraDrawSelectMode,
  TerraDrawFreehandMode,
  TerraDrawRenderMode,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import {
  deleteStudioFeature,
  fetchStudioContext,
  fetchStudioFeatures,
  saveStudioFeature,
  updateStudioFeature,
} from './api'
import type { CurveNode } from './geometry'
import {
  describeCurveNodes,
  featureIdOf,
  isGateHostFeature,
  mirror,
  snapToRing,
  tessellateNodes,
} from './geometry'
import {
  LogoEditControls,
  centerOf,
  ensureLogoLayers,
  featureCentroid,
  featureRing,
  fitLogoToUnit,
  parseLogoCorners,
  raiseLogoLayers,
  syncFeatureLogos,
  type LogoCorners,
  type LogoDraft,
} from './logos'
import { MapTraceOverlay } from './TraceOverlay'
import { StudioHistory, reconcileFeatures, type StudioHistorySnap } from './studioHistory'
import { buildLevelChangerSteps } from './levelChangerMesh'

type Tool = 'select' | 'point' | 'polygon' | 'line' | 'freehand' | 'curve' | 'walk-curve' | 'gate'

function isBezierTool(t: Tool): boolean {
  return t === 'curve' || t === 'walk-curve'
}

function isStaticClickTool(t: Tool): boolean {
  return t === 'select' || t === 'gate' || isBezierTool(t)
}

const emptyFc = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] })

export function MapStudioPage() {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapObj = useRef<MapLibreMap | null>(null)
  const drawRef = useRef<TerraDraw | null>(null)
  const curveNodes = useRef<CurveNode[]>([])
  /** Hold Space + drag to pan without leaving the draw tool. */
  const spacePanRef = useRef(false)
  const savingRef = useRef(false)
  const toolRef = useRef<Tool>('select')
  const selectedIdRef = useRef<string | null>(null)
  const metaRef = useRef({ level: 0, floorId: '', storeId: '', title: '', type: 'shop' })

  const featuresRef = useRef<GeoJSON.Feature[]>([])
  const logoDraftRef = useRef<LogoDraft | null>(null)
  const historyRef = useRef(new StudioHistory())
  const [historyTick, setHistoryTick] = useState(0)

  const [tool, setTool] = useState<Tool>('select')
  const [level, setLevel] = useState(0)
  const [floorId, setFloorId] = useState('')
  const [storeId, setStoreId] = useState('')
  const [title, setTitle] = useState('')
  const [help, setHelp] = useState('Select a tool and draw on the map.')
  const [metricsHtml, setMetricsHtml] = useState(
    'Draw a curve to see length, angle, and straight vs curved tips.',
  )
  const [floatTip, setFloatTip] = useState<{ text: string; x: number; y: number } | null>(null)
  const [overlayFile, setOverlayFile] = useState<File | null>(null)
  const [overlayOpacity, setOverlayOpacity] = useState(55)
  const [adjustOverlay, setAdjustOverlay] = useState(false)
  const [overlayFitKey, setOverlayFitKey] = useState(0)
  const [mapInstance, setMapInstance] = useState<MapLibreMap | null>(null)
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null)
  const [selectedType, setSelectedType] = useState('shop')
  const [pairCode, setPairCode] = useState('')
  const [logoEditing, setLogoEditing] = useState(false)
  const [logoDraft, setLogoDraft] = useState<LogoDraft | null>(null)
  const [studioFullscreen, setStudioFullscreen] = useState(false)
  const [corridorCount, setCorridorCount] = useState(0)
  const [pathLineCount, setPathLineCount] = useState(0)

  toolRef.current = tool
  metaRef.current = { level, floorId, storeId, title, type: selectedType }
  logoDraftRef.current = logoEditing ? logoDraft : null

  function captureHistorySnap(): StudioHistorySnap {
    const draft = (drawRef.current?.getSnapshot() || []).map((f) => {
      const { id, ...rest } = f as GeoJSON.Feature & { id?: string | number }
      return {
        ...rest,
        id,
        properties: { ...(f.properties || {}) },
      } as GeoJSON.Feature
    })
    return {
      curveNodes: JSON.parse(JSON.stringify(curveNodes.current)) as CurveNode[],
      draftFeatures: draft,
      features: JSON.parse(JSON.stringify(featuresRef.current)) as GeoJSON.Feature[],
    }
  }

  function bumpHistoryUi() {
    setHistoryTick((n) => n + 1)
  }

  function pushHistory() {
    historyRef.current.push(captureHistorySnap())
    bumpHistoryUi()
  }

  async function applyHistorySnap(snap: StudioHistorySnap) {
    const map = mapObj.current
    const draw = drawRef.current
    if (!map || !draw) return
    historyRef.current.applying = true
    savingRef.current = true
    try {
      const previous = featuresRef.current
      curveNodes.current = JSON.parse(JSON.stringify(snap.curveNodes))
      syncCurvePreview()

      draw.clear()
      if (snap.draftFeatures.length) {
        draw.addFeatures(
          snap.draftFeatures.map((f) => ({
            type: 'Feature' as const,
            properties: { ...(f.properties || {}), mode: (f.properties as { mode?: string })?.mode || 'polygon' },
            geometry: f.geometry,
          })) as Parameters<TerraDraw['addFeatures']>[0],
        )
      }

      await reconcileFeatures(previous, snap.features)
      featuresRef.current = snap.features
      const normalized: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: snap.features.map((f) => {
          const id = String(f.id ?? f.properties?.id ?? '')
          return { ...f, id, properties: { ...(f.properties || {}), id } }
        }),
      }
      const src = map.getSource('existing') as maplibregl.GeoJSONSource | undefined
      src?.setData(normalized)
      const stepsSrc = map.getSource('level-changer-steps') as maplibregl.GeoJSONSource | undefined
      stepsSrc?.setData(buildLevelChangerSteps(normalized.features))
      ensureLogoLayers(map)
      await syncFeatureLogos(map, featuresRef.current, logoDraftRef.current)
      raiseExistingLayers(map)
    } finally {
      historyRef.current.applying = false
      savingRef.current = false
      bumpHistoryUi()
    }
  }

  async function undoStudio() {
    const snap = historyRef.current.undo()
    if (!snap) return
    await applyHistorySnap(snap)
    setHelp('Undo.')
  }

  async function redoStudio() {
    const snap = historyRef.current.redo()
    if (!snap) return
    await applyHistorySnap(snap)
    setHelp('Redo.')
  }

  /** Must click within this many screen pixels of the first point to close. */
  const CLOSE_PX = 14

  function raiseExistingLayers(map: MapLibreMap) {
    // After map.remove() or before style is ready, MapLibre's style is undefined
    // and getLayer() throws — ignore those frames.
    try {
      if (!map.getStyle()) return
    } catch {
      return
    }
    for (const id of [
      'existing-fill',
      'existing-outline',
      'existing-elevator',
      'existing-changer-base',
      'level-changer-steps-fill',
      'existing-line',
      'existing-line-hit',
      'existing-point',
      'existing-point-hit',
    ]) {
      try {
        if (map.getLayer(id)) map.moveLayer(id)
      } catch {
        /* ignore */
      }
    }
    raiseLogoLayers(map)
  }

  function pixelDist(
    map: MapLibreMap,
    a: [number, number],
    b: [number, number],
  ): number {
    const pa = map.project({ lng: a[0], lat: a[1] })
    const pb = map.project({ lng: b[0], lat: b[1] })
    return Math.hypot(pa.x - pb.x, pa.y - pb.y)
  }

  function resetMapCursor(map: MapLibreMap, mode: 'draw' | 'select' | 'pan' | 'panning') {
    const canvas = map.getCanvas()
    const container = map.getContainer()
    if (mode === 'pan') {
      canvas.style.cursor = 'grab'
      container.style.cursor = 'grab'
      return
    }
    if (mode === 'panning') {
      canvas.style.cursor = 'grabbing'
      container.style.cursor = 'grabbing'
      return
    }
    if (mode === 'draw') {
      canvas.style.cursor = 'crosshair'
      container.style.cursor = 'crosshair'
      return
    }
    canvas.style.removeProperty('cursor')
    container.style.removeProperty('cursor')
  }

  const { data: ctx } = useQuery({ queryKey: ['studio-context'], queryFn: fetchStudioContext })

  function typeFromStoreId(sid: string): string {
    const store = ctx?.stores.find((s) => s.id === sid)
    if (store?.is_elevator) return 'elevator'
    if (store?.is_stairs) return 'stairs'
    if (store?.is_escalator) return 'escalator'
    // Fallback if group flags were not checked but the store/group is named for it
    const label = `${store?.group_name || ''} ${store?.name || ''}`.toLowerCase()
    if (label.includes('elevator')) return 'elevator'
    if (label.includes('escalator')) return 'escalator'
    if (label.includes('stair')) return 'stairs'
    return 'shop'
  }

  const selectedStore = storeId ? ctx?.stores.find((s) => s.id === storeId) : null
  const changerFromStore = storeId ? typeFromStoreId(storeId) : 'shop'
  const selectedLevelChanger =
    changerFromStore === 'elevator'
      ? 'Elevator'
      : changerFromStore === 'stairs'
        ? 'Stairs'
        : changerFromStore === 'escalator'
          ? 'Escalator'
          : selectedType === 'elevator' ||
              selectedType === 'stairs' ||
              selectedType === 'escalator'
            ? selectedType.charAt(0).toUpperCase() + selectedType.slice(1)
            : null

  const isSelectedLevelChanger = Boolean(selectedLevelChanger)

  const selectedFeature = selectedServerId
    ? featuresRef.current.find((f) => String(f.id ?? f.properties?.id) === selectedServerId)
    : null
  const selectedLogoUrl =
    (selectedFeature?.properties?.logo_url as string | undefined) ||
    ctx?.stores.find((s) => s.id === (selectedFeature?.properties?.store_id || storeId))?.logo_url ||
    null

  function applySelection(id: string | null) {
    const map = mapObj.current
    const prev = selectedIdRef.current
    if (map && prev && prev !== id) {
      try {
        map.setFeatureState({ source: 'existing', id: prev }, { selected: false })
      } catch {
        /* ignore */
      }
    }

    selectedIdRef.current = id
    setSelectedServerId(id)
    setLogoEditing(false)
    setLogoDraft(null)
    logoDraftRef.current = null
    if (!id) {
      setPairCode('')
      if (map) {
        try {
          void syncFeatureLogos(map, featuresRef.current, null)
        } catch {
          /* ignore */
        }
      }
      return
    }

    if (map) {
      try {
        map.setFeatureState({ source: 'existing', id }, { selected: true })
      } catch {
        /* ignore */
      }
    }

    const f = featuresRef.current.find((feat) => String(feat.id ?? feat.properties?.id) === id)
    if (!f?.properties) return
    const p = f.properties
    if (p.floor_id) setFloorId(String(p.floor_id))
    if (p.level != null && p.level !== '') setLevel(Number(p.level))
    setStoreId(p.store_id ? String(p.store_id) : '')
    setTitle(p.title ? String(p.title) : '')
    setSelectedType(p.type ? String(p.type) : 'shop')
    setPairCode(p.pair_code != null ? String(p.pair_code) : '')
  }

  useEffect(() => {
    if (ctx?.floors?.length && !floorId) {
      const base = ctx.floors.find((f) => f.level === 0) || ctx.floors[0]
      setFloorId(base.id)
      setLevel(base.level)
    }
  }, [ctx, floorId])

  useEffect(() => {
    if (!studioFullscreen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStudioFullscreen(false)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [studioFullscreen])

  useEffect(() => {
    const map = mapObj.current
    if (!map) return
    const t = window.setTimeout(() => {
      map.resize()
    }, 50)
    return () => window.clearTimeout(t)
  }, [studioFullscreen])

  useEffect(() => {
    if (!mapRef.current || mapObj.current) return
    const place = ctx?.place || { lng: 31.365422, lat: 30.081438 }
    const container = mapRef.current
    let cancelled = false
    let map: MapLibreMap | null = null
    const pendingTimers: number[] = []

    const boot = () => {
      if (cancelled || !container || mapObj.current) return

      map = new maplibregl.Map({
        container,
        pitch: 40,
        maxPitch: 60,
        style: {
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
                  'case',
                  ['==', ['get', 'type'], 'walkable'],
                  '#67e8f9',
                  ['coalesce', ['get', 'color'], '#00C1D5'],
                ],
                'fill-opacity': [
                  'case',
                  ['==', ['get', 'type'], 'walkable'],
                  [
                    'case',
                    ['boolean', ['feature-state', 'selected'], false],
                    0.4,
                    0.22,
                  ],
                  [
                    'case',
                    ['boolean', ['feature-state', 'selected'], false],
                    0.8,
                    0.45,
                  ],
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
              filter: ['==', ['geometry-type'], 'Polygon'],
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
                // Walk corridors (path-network / class=path) — cyan dashed for authoring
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
              // Invisible larger hit target so gates beat nearby corridor lines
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
        },
        center: [place.lng, place.lat],
        zoom: 17,
        bearing: -87,
      })

      mapObj.current = map
      setMapInstance(map)

      map.on('load', () => {
        if (!map) return
        map.resize()
        const closingStyles = {
          closingPointWidth: 7,
          closingPointColor: '#00C1D5' as const,
          closingPointOpacity: 1,
          closingPointOutlineWidth: 2,
          closingPointOutlineColor: '#ffffff' as const,
          closingPointOutlineOpacity: 1,
        }
        const draw = new TerraDraw({
          adapter: new TerraDrawMapLibreGLAdapter({ map, coordinatePrecision: 9 }),
          modes: [
            new TerraDrawSelectMode(),
            new TerraDrawRenderMode({
              modeName: 'static',
              styles: {
                polygonFillColor: '#00C1D5',
                polygonFillOpacity: 0.2,
                polygonOutlineColor: '#00C1D5',
                polygonOutlineWidth: 2,
                pointColor: '#00C1D5',
                pointWidth: 6,
                lineStringColor: '#00C1D5',
                lineStringWidth: 2,
              },
            }),
            new TerraDrawPointMode(),
            new TerraDrawPolygonMode({
              pointerDistance: CLOSE_PX,
              keyEvents: { cancel: 'Escape', finish: null },
              styles: {
                ...closingStyles,
                closingPointWidth: 7,
                fillColor: '#00C1D5',
                fillOpacity: 0.25,
                outlineColor: '#00C1D5',
                outlineWidth: 2,
                coordinatePointWidth: 6,
                coordinatePointColor: '#ffffff',
                coordinatePointOutlineColor: '#00C1D5',
                coordinatePointOutlineWidth: 2,
              },
            }),
            new TerraDrawLineStringMode({
              pointerDistance: CLOSE_PX,
              keyEvents: { cancel: 'Escape', finish: 'Enter' },
            }),
            new TerraDrawFreehandMode({
              autoClose: true,
              preventPointsNearClose: true,
              styles: {
                ...closingStyles,
                closingPointWidth: 7,
              },
            }),
          ],
        })
        draw.start()
        draw.setMode('static')
        drawRef.current = draw
        // Native grab-cursor pan fights drawing/selection — pan only via Space+drag
        map.dragPan.disable()
        raiseExistingLayers(map)
        void loadExisting(map, level, { history: 'reset' })
        requestAnimationFrame(() => {
          if (cancelled || !map) return
          map.resize()
          raiseExistingLayers(map)
        })
        pendingTimers.push(
          window.setTimeout(() => {
            if (cancelled || !map) return
            map.resize()
            raiseExistingLayers(map)
          }, 150),
        )
      })
    }

    // Wait one frame so the grid cell has real width/height
    const raf = requestAnimationFrame(boot)

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      for (const t of pendingTimers) window.clearTimeout(t)
      drawRef.current?.stop()
      drawRef.current = null
      map?.remove()
      mapObj.current = null
      setMapInstance(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.place?.lng, ctx?.place?.lat])

  useEffect(() => {
    const map = mapObj.current
    if (!map?.isStyleLoaded()) return
    // Selection belongs to one floor — clear when switching levels
    if (selectedIdRef.current) {
      applySelection(null)
    }
    void loadExisting(map, level, { history: 'reset' })
  }, [level])

  useEffect(() => {
    const draw = drawRef.current
    if (!draw) return
    // Switching tools clears an in-progress Bézier draft
    curveNodes.current = []
    syncCurvePreview()
    setFloatTip(null)
    if (isBezierTool(tool)) {
      // static = Terra Draw does not steal clicks
      draw.setMode('static')
      if (tool === 'curve') {
        setHelp(
          'Curve (walkable floor): click anchors · Alt+drag handles · click cyan first point or Enter to close · saves walkable',
        )
      } else {
        setHelp(
          'Walk curve (corridor): click anchors · Alt+drag handles · Enter finishes · saves path-network centerline',
        )
      }
      return
    }
    if (tool === 'gate') {
      draw.setMode('static')
      setHelp(
        'Gate: select a shop/unit first, then click its edge to place entrance gates (multiple allowed). Routes only use gates.',
      )
      return
    }
    const modeMap: Record<Exclude<Tool, 'curve' | 'walk-curve' | 'gate'>, string> = {
      // static so map click can hit saved corridors / shapes
      select: 'static',
      point: 'point',
      polygon: 'polygon',
      line: 'linestring',
      freehand: 'freehand',
    }
    draw.setMode(modeMap[tool as Exclude<Tool, 'curve' | 'walk-curve' | 'gate'>])
    if (tool === 'select') {
      setHelp('Select: click a walk corridor (dashed line) or shape, then Delete / Backspace')
    } else if (tool === 'polygon') {
      setHelp('Polygon: click vertices · click the first point (cyan) to close & auto-save · Space+drag pans')
    } else if (tool === 'freehand') {
      setHelp('Freehand: draw · return to start to close & auto-save · Space+drag pans')
    } else if (tool === 'line') {
      setHelp(
        'Walk corridor (line): draw centerline · auto-saves as path-network / class=path for visitor directions · Space+drag pans',
      )
    } else {
      setHelp(`Tool: ${tool}. Finish shape to auto-save, then draw the next. Space+drag pans.`)
    }
  }, [tool])

  // Click saved features (Select) or place gates (Gate tool)
  useEffect(() => {
    const map = mapInstance
    if (!map) return

    const HIT_LAYERS = [
      'existing-point-hit',
      'existing-point',
      'existing-line-hit',
      'existing-changer-base',
      'existing-elevator',
      'existing-fill',
    ] as const

    const resolveGateHost = (): GeoJSON.Feature | null => {
      const id = selectedIdRef.current
      if (!id) return null
      const f = featuresRef.current.find((feat) => String(feat.id ?? feat.properties?.id) === id)
      if (!f) return null
      if (isGateHostFeature(f)) return f
      if (String(f.properties?.type || '') === 'gate') {
        const hostId = String(f.properties?.host_feature_id || '')
        if (!hostId) return null
        return (
          featuresRef.current.find((feat) => String(feat.id ?? feat.properties?.id) === hostId) ||
          null
        )
      }
      return null
    }

    const onClick = async (e: maplibregl.MapMouseEvent) => {
      if (spacePanRef.current) return
      if (adjustOverlay) return

      // —— Gate placement ——
      if (toolRef.current === 'gate') {
        if (savingRef.current) return
        const host = resolveGateHost()
        if (!host || !isGateHostFeature(host)) {
          setHelp('Select a shop / unit first, then click Gate and click the unit edge.')
          return
        }
        const hostId = featureIdOf(host)
        const ring = featureRing(host)
        if (!ring?.length) {
          setHelp('Selected unit has no polygon edge to place a gate on.')
          return
        }
        const snapped = snapToRing(e.lngLat.lng, e.lngLat.lat, ring) || [
          e.lngLat.lng,
          e.lngLat.lat,
        ]
        savingRef.current = true
        try {
          await persistGeometry(
            { type: 'Point', coordinates: snapped },
            {
              type: 'gate',
              clearTitle: false,
              select: false,
              stayOnTool: true,
              properties_extra: { host_feature_id: hostId },
              store_id: null,
              title: 'Gate',
            },
          )
          pushHistory()
          const count = featuresRef.current.filter(
            (g) =>
              String(g.properties?.type) === 'gate' &&
              String(g.properties?.host_feature_id || '') === hostId,
          ).length
          setHelp(`Gate saved on unit (${count} gate${count === 1 ? '' : 's'}). Click again for another.`)
        } catch {
          setHelp('Gate save failed — check admin token / API.')
        } finally {
          savingRef.current = false
        }
        return
      }

      if (toolRef.current !== 'select') return

      const layers = HIT_LAYERS.filter((id) => {
        try {
          return Boolean(map.getLayer(id))
        } catch {
          return false
        }
      })
      if (!layers.length) return

      const hits = map.queryRenderedFeatures(e.point, { layers: [...layers] })
      if (!hits.length) {
        applySelection(null)
        setHelp('Nothing selected. Click a dashed walk corridor or a shape.')
        return
      }

      // Gates first (sit on edges near corridors), then lines, then other points, then fills
      const ranked = [...hits].sort((a, b) => {
        const score = (f: (typeof hits)[0]) => {
          if (String(f.properties?.type || '') === 'gate') return -1
          const t = f.geometry?.type
          if (t === 'LineString' || t === 'MultiLineString') return 0
          if (t === 'Point') return 1
          return 2
        }
        return score(a) - score(b)
      })

      const id = String(ranked[0].properties?.id ?? ranked[0].id ?? '')
      if (!id) {
        applySelection(null)
        return
      }
      applySelection(id)
      const typ = String(ranked[0].properties?.type || ranked[0].geometry?.type || 'feature')
      if (typ === 'gate') {
        setHelp('Selected gate. Press Delete to remove, or use the Delete button.')
      } else {
        setHelp(`Selected ${typ}. Press Delete / Backspace or use Gate tool to add entrances.`)
      }
    }

    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [mapInstance, adjustOverlay])

  // Auto-save when a shape is finished (polygon close on first point, etc.)
  useEffect(() => {
    const draw = drawRef.current
    if (!draw || !mapInstance) return

    const onFinish = (id: string | number) => {
      void (async () => {
        if (savingRef.current) return
        const feature = draw.getSnapshotFeature(id)
        if (!feature?.geometry) return
        savingRef.current = true
        try {
          await persistGeometry(feature.geometry, { clearOverlay: false, clearTitle: true })
          if (draw.hasFeature(id)) draw.removeFeatures([id])
          setHelp('Saved. Click to start the next shape.')
        } catch {
          setHelp('Save failed — fix and use Save drawing, or try again.')
        } finally {
          savingRef.current = false
        }
      })()
    }

    draw.on('finish', onFinish)
    return () => draw.off('finish', onFinish)
  }, [mapInstance])

  // Space + drag = temporary map pan (keeps current draw tool / in-progress shape)
  useEffect(() => {
    const map = mapInstance
    if (!map) return
    const canvas = map.getCanvas()

    let spaceHeld = false
    let dragging = false
    let last: { x: number; y: number } | null = null

    const isTyping = (target: EventTarget | null) => {
      const el = target as HTMLElement | null
      if (!el) return false
      const tag = el.tagName
      return (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        el.isContentEditable
      )
    }

    const setCursor = (value: string) => {
      canvas.style.cursor = value
      map.getContainer().style.cursor = value
    }

    const endDrag = () => {
      dragging = false
      last = null
      spacePanRef.current = spaceHeld
      setCursor(spaceHeld ? 'grab' : '')
    }

    const clearSpace = () => {
      spaceHeld = false
      spacePanRef.current = false
      dragging = false
      last = null
      setCursor('')
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || isTyping(e.target)) return
      e.preventDefault()
      spaceHeld = true
      spacePanRef.current = true
      setCursor(dragging ? 'grabbing' : 'grab')
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      e.preventDefault()
      spaceHeld = false
      if (!dragging) {
        spacePanRef.current = false
        setCursor('')
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      if (!spaceHeld || e.button !== 0) return
      e.preventDefault()
      e.stopImmediatePropagation()
      dragging = true
      last = { x: e.clientX, y: e.clientY }
      setCursor('grabbing')
      try {
        canvas.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging || !last) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const dx = e.clientX - last.x
      const dy = e.clientY - last.y
      last = { x: e.clientX, y: e.clientY }
      map.panBy([-dx, -dy], { animate: false })
    }

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return
      e.preventDefault()
      e.stopImmediatePropagation()
      try {
        canvas.releasePointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
      endDrag()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', clearSpace)
    canvas.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('pointermove', onPointerMove, true)
    window.addEventListener('pointerup', onPointerUp, true)
    window.addEventListener('pointercancel', onPointerUp, true)

    return () => {
      clearSpace()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', clearSpace)
      canvas.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('pointerup', onPointerUp, true)
      window.removeEventListener('pointercancel', onPointerUp, true)
    }
  }, [mapInstance])

  async function loadExisting(
    map: MapLibreMap,
    lvl: number,
    opts: { history?: 'reset' | 'push' | 'none' } = { history: 'none' },
  ) {
    const fc = await fetchStudioFeatures(lvl)
    try {
      if (!map.getStyle()) return
    } catch {
      return
    }
    featuresRef.current = fc.features || []
    // Ensure each feature has a stable string id for promoteId + feature-state
    const normalized: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: (fc.features || []).map((f) => {
        const id = String(f.id ?? f.properties?.id ?? '')
        return {
          ...f,
          id,
          properties: { ...(f.properties || {}), id },
        }
      }),
    }
    featuresRef.current = normalized.features
    const corridors = normalized.features.filter((f) => {
      const p = f.properties || {}
      return (
        p.type === 'walkable' ||
        p.class === 'path' ||
        p.type === 'path-network' ||
        p.type === 'routing' ||
        f.geometry?.type === 'LineString' ||
        f.geometry?.type === 'MultiLineString'
      )
    }).length
    setCorridorCount(corridors)
    const pathLines = normalized.features.filter((f) => {
      const p = f.properties || {}
      return (
        p.class === 'path' ||
        p.type === 'path-network' ||
        p.type === 'routing' ||
        f.geometry?.type === 'LineString' ||
        f.geometry?.type === 'MultiLineString'
      )
    }).length
    setPathLineCount(pathLines)
    const src = map.getSource('existing') as maplibregl.GeoJSONSource | undefined
    src?.setData(normalized)
    const stepsSrc = map.getSource('level-changer-steps') as maplibregl.GeoJSONSource | undefined
    stepsSrc?.setData(buildLevelChangerSteps(normalized.features))
    const syncLogos = async () => {
      if (!map.isStyleLoaded()) return
      ensureLogoLayers(map)
      await syncFeatureLogos(map, featuresRef.current, logoDraftRef.current)
      raiseExistingLayers(map)
    }
    if (map.isStyleLoaded()) {
      await syncLogos()
    } else {
      map.once('idle', () => {
        void syncLogos()
      })
    }
    // Re-apply selection only if that feature exists on this floor
    if (selectedIdRef.current) {
      const stillOnFloor = normalized.features.some(
        (f) => String(f.id ?? f.properties?.id) === selectedIdRef.current,
      )
      if (stillOnFloor) {
        try {
          map.setFeatureState(
            { source: 'existing', id: selectedIdRef.current },
            { selected: true },
          )
        } catch {
          /* ignore */
        }
      } else {
        applySelection(null)
      }
    }
    if (!historyRef.current.applying) {
      if (opts.history === 'reset') {
        historyRef.current.reset(captureHistorySnap())
        bumpHistoryUi()
      } else if (opts.history === 'push') {
        pushHistory()
      }
    }
  }

  function syncCurvePreview() {
    const map = mapObj.current
    if (!map) return
    const nodes = curveNodes.current
    const coords = tessellateNodes(nodes, 16)
    const preview = map.getSource('curve-preview') as maplibregl.GeoJSONSource
    const handles = map.getSource('curve-handles') as maplibregl.GeoJSONSource
    if (!isBezierTool(tool) || !nodes.length) {
      preview?.setData(emptyFc())
      handles?.setData(emptyFc())
      return
    }
    preview?.setData({
      type: 'FeatureCollection',
      features:
        coords.length >= 2
          ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }]
          : [],
    })
    const hf: GeoJSON.Feature[] = []
    nodes.forEach((n, i) => {
      hf.push({
        type: 'Feature',
        properties: {
          kind: 'anchor',
          i,
          closeTarget: tool === 'curve' && nodes.length >= 3 && i === 0 ? 1 : 0,
        },
        geometry: { type: 'Point', coordinates: n.coord },
      })
      if (n.handleIn) {
        hf.push({
          type: 'Feature',
          properties: { kind: 'arm' },
          geometry: { type: 'LineString', coordinates: [n.coord, n.handleIn] },
        })
        hf.push({
          type: 'Feature',
          properties: { kind: 'knob' },
          geometry: { type: 'Point', coordinates: n.handleIn },
        })
      }
      if (n.handleOut) {
        hf.push({
          type: 'Feature',
          properties: { kind: 'arm' },
          geometry: { type: 'LineString', coordinates: [n.coord, n.handleOut] },
        })
        hf.push({
          type: 'Feature',
          properties: { kind: 'knob' },
          geometry: { type: 'Point', coordinates: n.handleOut },
        })
      }
    })
    handles?.setData({ type: 'FeatureCollection', features: hf })
    if (nodes.length >= 2) {
      const desc = describeCurveNodes(nodes)
      setMetricsHtml(desc.html)
      // Keep tip text ready; position updated on mousemove
      setFloatTip((prev) =>
        desc.tip ? { text: desc.tip, x: prev?.x ?? 16, y: prev?.y ?? 16 } : null,
      )
    } else {
      setMetricsHtml('Add at least 2 anchors to see length / bearing.')
      setFloatTip(null)
    }
  }

  useEffect(() => {
    const map = mapObj.current
    if (!map) return
    const canvas = map.getCanvas()

    let curveDragging = false
    let curveDragIndex = -1
    let activePointerId: number | null = null

    const clientToLngLat = (clientX: number, clientY: number): [number, number] => {
      const rect = canvas.getBoundingClientRect()
      const point = new maplibregl.Point(clientX - rect.left, clientY - rect.top)
      const ll = map.unproject(point)
      return [ll.lng, ll.lat]
    }

    const updateHandle = (clientX: number, clientY: number) => {
      if (!curveDragging || curveDragIndex < 0) return
      const node = curveNodes.current[curveDragIndex]
      if (!node) return
      const handle = clientToLngLat(clientX, clientY)
      node.handleOut = handle
      node.handleIn = mirror(node.coord, handle)
      syncCurvePreview()
      // Keep tip glued to pointer during Alt-drag (even outside the map)
      if (curveNodes.current.length >= 2) {
        const rect = canvas.getBoundingClientRect()
        const desc = describeCurveNodes(curveNodes.current)
        if (desc.tip) {
          setFloatTip({
            text: desc.tip,
            x: clientX - rect.left,
            y: clientY - rect.top,
          })
        }
      }
    }

    const endDrag = () => {
      if (!curveDragging) return
      curveDragging = false
      curveDragIndex = -1
      if (activePointerId != null) {
        try {
          canvas.releasePointerCapture(activePointerId)
        } catch {
          /* ignore */
        }
        activePointerId = null
      }
      window.removeEventListener('pointermove', onWinMove)
      window.removeEventListener('pointerup', onWinUp)
      window.removeEventListener('pointercancel', onWinUp)
    }

    const onWinMove = (e: PointerEvent) => {
      if (!curveDragging) return
      e.preventDefault()
      updateHandle(e.clientX, e.clientY)
    }

    const onWinUp = (e: PointerEvent) => {
      if (!curveDragging) return
      if (activePointerId != null && e.pointerId !== activePointerId) return
      updateHandle(e.clientX, e.clientY)
      endDrag()
    }

    const onDown = (e: maplibregl.MapMouseEvent) => {
      if (e.originalEvent.button !== 0) return
      if (spacePanRef.current || adjustOverlay) return
      if (!isBezierTool(tool)) return
      e.preventDefault()
      const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      const alt = e.originalEvent.altKey || e.originalEvent.metaKey

      // Curve (walkable) only: click near first point (≥3) → close as polygon
      if (tool === 'curve' && !alt && curveNodes.current.length >= 3) {
        const first = curveNodes.current[0].coord
        if (pixelDist(map, first, coord) <= CLOSE_PX) {
          void finishCurveClosed()
          return
        }
      }

      if (alt) {
        pushHistory()
        curveNodes.current.push({ coord, handleIn: null, handleOut: [...coord] })
        curveDragging = true
        curveDragIndex = curveNodes.current.length - 1
        const pe = e.originalEvent as PointerEvent
        activePointerId = typeof pe.pointerId === 'number' ? pe.pointerId : 1
        try {
          canvas.setPointerCapture(activePointerId)
        } catch {
          /* ignore */
        }
        // Window listeners keep control when the pointer leaves the map / curve
        window.addEventListener('pointermove', onWinMove, { passive: false })
        window.addEventListener('pointerup', onWinUp)
        window.addEventListener('pointercancel', onWinUp)
      } else {
        pushHistory()
        if (curveNodes.current.length >= 2) {
          const prev = curveNodes.current[curveNodes.current.length - 1]
          if (prev.handleOut) prev.handleOut = null
        }
        curveNodes.current.push({ coord, handleIn: null, handleOut: null })
      }
      syncCurvePreview()
    }

    map.on('mousedown', onDown)

    return () => {
      endDrag()
      map.off('mousedown', onDown)
    }
  }, [tool, adjustOverlay, level])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const typing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)

      if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault()
        void undoStudio()
        return
      }
      if (
        !typing &&
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))
      ) {
        e.preventDefault()
        void redoStudio()
        return
      }

      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedServerId &&
        (tool === 'select' || tool === 'gate' || selectedType === 'gate') &&
        !typing
      ) {
        e.preventDefault()
        void onDeleteSelected()
        return
      }

      if (!isBezierTool(tool)) return
      if (e.key === 'Enter') {
        e.preventDefault()
        if (tool === 'curve') {
          if (curveNodes.current.length >= 3) void finishCurveClosed()
          else setHelp('Need 3+ points to close a walkable area')
        } else {
          if (curveNodes.current.length >= 2) void finishWalkCurve()
          else setHelp('Need 2+ points for a walk curve')
        }
      }
      if (e.key === 'Escape') {
        pushHistory()
        curveNodes.current = []
        syncCurvePreview()
      }
      if (e.key === 'Backspace' && curveNodes.current.length) {
        e.preventDefault()
        pushHistory()
        curveNodes.current.pop()
        syncCurvePreview()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool, selectedServerId, selectedType])

  async function finishWalkCurve() {
    if (savingRef.current) return
    if (curveNodes.current.length < 2) {
      setHelp('Need 2+ points for a walk curve')
      return
    }
    const coordinates = tessellateNodes(curveNodes.current, 12)
    if (coordinates.length < 2) return

    curveNodes.current = []
    syncCurvePreview()
    savingRef.current = true
    try {
      await persistGeometry(
        { type: 'LineString', coordinates },
        {
          clearOverlay: false,
          clearTitle: true,
          type: 'path-network',
          stayOnTool: true,
          select: false,
        },
      )
      pushHistory()
      setHelp('Walk curve saved. Click to start the next corridor curve.')
    } catch {
      setHelp('Save failed — try again.')
    } finally {
      savingRef.current = false
    }
  }

  async function finishCurveClosed() {
    if (savingRef.current) return
    if (curveNodes.current.length < 3) {
      setHelp('Need 3+ points to close a walkable area')
      return
    }
    const coordinates = tessellateNodes(curveNodes.current, 12)
    if (coordinates.length < 3) return
    const ring: [number, number][] = coordinates.map((c) => [c[0], c[1]])
    const a = ring[0]
    const b = ring[ring.length - 1]
    if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]])

    curveNodes.current = []
    syncCurvePreview()
    savingRef.current = true
    try {
      await persistGeometry(
        { type: 'Polygon', coordinates: [ring] },
        {
          clearOverlay: false,
          clearTitle: true,
          type: 'walkable',
          stayOnTool: true,
          select: false,
        },
      )
      pushHistory()
      setHelp('Walkable floor saved. Click to start the next shape.')
    } catch {
      setHelp('Save failed — try again.')
    } finally {
      savingRef.current = false
    }
  }

  async function persistGeometry(
    geometry: GeoJSON.Geometry,
    opts: {
      clearOverlay?: boolean
      clearTitle?: boolean
      reload?: boolean
      select?: boolean
      type?: string
      stayOnTool?: boolean
      properties_extra?: Record<string, unknown>
      store_id?: string | null
      title?: string | null
    } = {},
  ) {
    const { level: lvl, floorId: fid, storeId: sid, title: ttl } = metaRef.current
    let type = opts.type || 'shop'
    if (!opts.type) {
      if (geometry.type === 'Point') type = 'poi'
      if (geometry.type === 'LineString' || geometry.type === 'MultiLineString') type = 'path-network'
      if (geometry.type === 'Polygon' && sid) {
        const fromGroup = typeFromStoreId(sid)
        if (fromGroup !== 'shop') type = fromGroup
      }
    }

    let x: number | null = null
    let y: number | null = null
    if (geometry.type === 'Point') {
      x = geometry.coordinates[0]
      y = geometry.coordinates[1]
    } else if (geometry.type === 'LineString') {
      const mid = geometry.coordinates[Math.floor(geometry.coordinates.length / 2)]
      x = mid[0]
      y = mid[1]
    } else if (geometry.type === 'Polygon') {
      const ring = geometry.coordinates[0]
      let sx = 0
      let sy = 0
      const n = Math.max(1, ring.length - 1)
      for (let i = 0; i < n; i++) {
        sx += ring[i][0]
        sy += ring[i][1]
      }
      x = sx / n
      y = sy / n
    }

    const storeForSave =
      opts.store_id !== undefined
        ? opts.store_id
        : type === 'walkable' || type === 'gate'
          ? null
          : sid || null

    const saved = (await saveStudioFeature({
      type,
      class:
        type === 'path-network'
          ? 'path'
          : type === 'walkable'
            ? 'walkable'
            : type === 'gate'
              ? 'gate'
              : null,
      usecase:
        type === 'walkable' || type === 'path-network' || type === 'gate'
          ? 'routing'
          : undefined,
      level: lvl,
      floor_id: fid || null,
      store_id: storeForSave,
      title: opts.title !== undefined ? opts.title : ttl || (type === 'walkable' ? 'Walkable' : null),
      x,
      y,
      geometry,
      placement_status: 'placed',
      properties_extra: opts.properties_extra,
      metadata:
        x != null && y != null && type === 'shop'
          ? { logo: { lng: x, lat: y, size: 0.45 } }
          : undefined,
    })) as GeoJSON.Feature

    if (opts.clearTitle !== false) setTitle('')
    if (opts.clearOverlay) {
      setOverlayFile(null)
      setAdjustOverlay(false)
    }
    if (opts.reload !== false && mapObj.current) {
      await loadExisting(mapObj.current, lvl)
    }

    const savedId = String(saved?.id ?? saved?.properties?.id ?? '')
    if (savedId && opts.select !== false) {
      applySelection(savedId)
      if (!opts.stayOnTool) setTool('select')
      const hasLogo = Boolean(
        saved?.properties?.logo_url ||
          ctx?.stores.find((s) => s.id === sid)?.logo_url,
      )
      if (hasLogo) {
        setHelp('Saved. Click “Edit logo” to drag/resize the logo on the unit.')
      }
    }

    return saved
  }

  async function onSave() {
    const draw = drawRef.current
    if (tool === 'curve' && curveNodes.current.length >= 3) {
      await finishCurveClosed()
      return
    }
    if (tool === 'walk-curve' && curveNodes.current.length >= 2) {
      await finishWalkCurve()
      return
    }
    if (isBezierTool(tool) && curveNodes.current.length > 0) {
      setHelp(
        tool === 'curve'
          ? 'Need 3+ points, then close (cyan first point or Enter).'
          : 'Need 2+ points, then Enter to finish the walk curve.',
      )
      return
    }
    const feats = (draw?.getSnapshot() || []).filter((f) => f.geometry)
    if (!feats.length) {
      alert('Draw something first')
      return
    }
    if (savingRef.current) return
    savingRef.current = true
    try {
      let savedCount = 0
      for (const f of feats) {
        await persistGeometry(f.geometry, {
          clearOverlay: false,
          clearTitle: true,
          reload: false,
          select: false,
        })
        savedCount += 1
      }
      draw?.clear()
      setOverlayFile(null)
      setAdjustOverlay(false)
      if (mapObj.current) await loadExisting(mapObj.current, level, { history: 'push' })
      setHelp(
        savedCount === 1
          ? 'Saved 1 drawing (including walk corridors).'
          : `Saved ${savedCount} drawings (including walk corridors).`,
      )
    } catch {
      setHelp('Save failed — some drafts may still be on the map. Try again.')
    } finally {
      savingRef.current = false
    }
  }

  function onLogoCornersChange(corners: LogoCorners) {
    setLogoDraft((prev) => (prev ? { ...prev, corners } : prev))
  }

  async function onUpdateSelected() {
    if (!selectedServerId) return
    const fl = ctx?.floors.find((f) => f.id === floorId)
    const selected = featuresRef.current.find(
      (feat) => String(feat.id ?? feat.properties?.id) === selectedServerId,
    )
    const geomType = selected?.geometry?.type
    const isCorridor =
      geomType === 'LineString' ||
      geomType === 'MultiLineString' ||
      selectedType === 'path-network' ||
      selectedType === 'routing'
    const type = isCorridor
      ? 'path-network'
      : storeId
        ? typeFromStoreId(storeId)
        : selectedType || 'shop'
    const isChanger =
      type === 'elevator' || type === 'stairs' || type === 'escalator'
    const props = (selected?.properties || {}) as Record<string, unknown>
    const properties_extra: Record<string, unknown> = {}
    if (props.host_feature_id != null && props.host_feature_id !== '') {
      properties_extra.host_feature_id = String(props.host_feature_id)
    }
    if (isChanger) {
      const code = pairCode.trim()
      if (code) properties_extra.pair_code = code
    } else if (props.pair_code != null && props.pair_code !== '') {
      properties_extra.pair_code = String(props.pair_code)
    }
    try {
      await updateStudioFeature(selectedServerId, {
        type,
        class: isCorridor ? 'path' : null,
        floor_id: floorId || null,
        level: fl?.level ?? level,
        store_id: isCorridor ? null : storeId || null,
        title: title || null,
        placement_status: 'placed',
        ...(isChanger || Object.keys(properties_extra).length
          ? { properties_extra }
          : {}),
      })
      if (mapObj.current) await loadExisting(mapObj.current, fl?.level ?? level)
      setSelectedType(type)
      setHelp(
        isChanger && pairCode.trim()
          ? `Saved. Pair code “${pairCode.trim()}” — use the same code on the matching ${type} on another floor.`
          : isCorridor
            ? 'Corridor properties saved.'
            : 'Properties saved.',
      )
    } catch {
      setHelp('Update failed.')
    }
  }

  function startLogoEdit() {
    if (!selectedServerId || !mapObj.current) return
    const map = mapObj.current
    const f = featuresRef.current.find(
      (feat) => String(feat.id ?? feat.properties?.id) === selectedServerId,
    )
    if (!f) {
      setHelp('Feature not found — reselect it.')
      return
    }
    const p = f.properties || {}
    const storeLogo =
      (p.logo_url as string | undefined) ||
      ctx?.stores.find((s) => s.id === String(p.store_id || storeId))?.logo_url ||
      null
    if (!storeLogo) {
      setHelp('This store has no logo — upload one on the Stores page first.')
      return
    }

    f.properties = { ...p, logo_url: storeLogo }

    const ring = featureRing(f) || undefined
    let corners = parseLogoCorners(p as Record<string, unknown>, f)
    if (!corners) {
      const center = featureCentroid(f)
      if (!center) {
        setHelp('Feature has no center point for the logo.')
        return
      }
      corners =
        fitLogoToUnit(ring) ??
        parseLogoCorners({ logo_lng: center[0], logo_lat: center[1], logo_size: 0.55 }, f)
    }
    if (!corners) {
      setHelp('Could not place logo on this feature.')
      return
    }

    const draft: LogoDraft = {
      featureId: selectedServerId,
      corners,
      logoUrl: storeLogo,
      ring,
    }

    setTool('select')
    setLogoDraft(draft)
    setLogoEditing(true)
    logoDraftRef.current = draft
    ensureLogoLayers(map)
    void syncFeatureLogos(map, featuresRef.current, draft).then(() => {
      raiseLogoLayers(map)
      const c = centerOf(corners!)
      map.easeTo({ center: c, duration: 350 })
    })
    setHelp(
      'Logo edit: drag body to move · corner handles to resize · top handle to rotate (same as Trace overlay)',
    )
  }

  async function saveLogoPlacement() {
    if (!selectedServerId || !logoDraft) return
    const [lng, lat] = centerOf(logoDraft.corners)
    try {
      await updateStudioFeature(selectedServerId, {
        metadata: {
          logo: {
            corners: logoDraft.corners,
            lng,
            lat,
            size: 0.55,
          },
        },
      })
      setLogoEditing(false)
      setLogoDraft(null)
      logoDraftRef.current = null
      if (mapObj.current) await loadExisting(mapObj.current, level)
      setHelp('Logo saved on top of the object.')
    } catch {
      setHelp('Logo save failed.')
    }
  }

  function cancelLogoEdit() {
    setLogoEditing(false)
    setLogoDraft(null)
    logoDraftRef.current = null
    if (mapObj.current) void syncFeatureLogos(mapObj.current, featuresRef.current, null)
    setHelp('Logo edit cancelled.')
  }

  function fitLogoNow() {
    if (!logoDraft?.ring) return
    const corners = fitLogoToUnit(logoDraft.ring)
    if (!corners) return
    setLogoDraft({ ...logoDraft, corners })
  }

  async function onDeleteSelected() {
    if (!selectedServerId) return
    if (!confirm('Delete this saved feature?')) return
    try {
      await deleteStudioFeature(selectedServerId)
      applySelection(null)
      setLogoEditing(false)
      setLogoDraft(null)
      logoDraftRef.current = null
      if (mapObj.current) await loadExisting(mapObj.current, level, { history: 'push' })
      setHelp('Deleted. Click another corridor or shape to select.')
    } catch {
      setHelp('Delete failed — check admin token / API.')
    }
  }

  async function onDeleteGate(gateId: string) {
    if (!gateId) return
    if (!confirm('Delete this gate?')) return
    try {
      await deleteStudioFeature(gateId)
      if (selectedIdRef.current === gateId) applySelection(null)
      if (mapObj.current) await loadExisting(mapObj.current, level, { history: 'push' })
      setHelp('Gate removed.')
    } catch {
      setHelp('Gate delete failed — check admin token / API.')
    }
  }

  async function onDeleteAllCorridorsOnFloor() {
    const corridors = featuresRef.current.filter((f) => {
      const p = f.properties || {}
      return (
        p.class === 'path' ||
        p.type === 'path-network' ||
        p.type === 'routing' ||
        f.geometry?.type === 'LineString' ||
        f.geometry?.type === 'MultiLineString'
      )
    })
    if (!corridors.length) {
      setHelp('No walk corridors on this floor.')
      return
    }
    if (
      !confirm(
        `Delete all ${corridors.length} walk corridor line(s) on this floor? Shop polygons stay.`,
      )
    ) {
      return
    }
    try {
      for (const f of corridors) {
        const id = String(f.id ?? f.properties?.id ?? '')
        if (id) await deleteStudioFeature(id)
      }
      applySelection(null)
      if (mapObj.current) await loadExisting(mapObj.current, level, { history: 'push' })
      setHelp(`Deleted ${corridors.length} walk corridor(s).`)
    } catch {
      setHelp('Bulk delete failed — check admin token / API.')
    }
  }

  const tools: { id: Tool; label: string }[] = [
    { id: 'select', label: 'Select' },
    { id: 'gate', label: 'Gate' },
    { id: 'point', label: 'Point' },
    { id: 'polygon', label: 'Polygon' },
    { id: 'line', label: 'Walk corridor' },
    { id: 'walk-curve', label: 'Walk curve' },
    { id: 'freehand', label: 'Freehand' },
    { id: 'curve', label: 'Curve' },
  ]

  const selectedIsCorridor =
    selectedType === 'path-network' ||
    selectedType === 'routing' ||
    (selectedFeature?.properties as { class?: string } | undefined)?.class === 'path' ||
    selectedFeature?.geometry?.type === 'LineString' ||
    selectedFeature?.geometry?.type === 'MultiLineString'

  const selectedIsWalkable = selectedType === 'walkable'

  // historyTick re-renders Undo/Redo enabled state
  const canUndo = historyTick >= 0 && historyRef.current.canUndo
  const canRedo = historyTick >= 0 && historyRef.current.canRedo

  const sidebar = (
    <div className={`card space-y-3 ${studioFullscreen ? 'h-full overflow-y-auto' : ''}`}>
      {studioFullscreen && (
        <div className="flex items-center justify-between gap-2 sticky top-0 z-10 bg-[var(--panel)] pb-2 border-b border-[var(--border)]">
          <div className="text-sm font-semibold">Map Studio</div>
          <button type="button" className="btn secondary" onClick={() => setStudioFullscreen(false)}>
            Exit full screen
          </button>
        </div>
      )}
      <div className="field">
        <label>Floor</label>
        <select
          value={floorId}
          onChange={(e) => {
            const fl = ctx?.floors.find((f) => f.id === e.target.value)
            applySelection(null)
            setFloorId(e.target.value)
            if (fl) setLevel(fl.level)
          }}
        >
          {(ctx?.floors || []).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({f.level})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Store</label>
        <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
          <option value="">— none —</option>
          {(ctx?.stores || []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.group_name ? `${s.group_name} — ` : ''}
              {s.name}
            </option>
          ))}
        </select>
        {storeId && (
          <div className="mt-2 flex items-center gap-2 text-sm muted">
            <span
              className="inline-block h-3 w-3 rounded border border-[var(--border)]"
              style={{
                background: ctx?.stores.find((s) => s.id === storeId)?.color || '#00C1D5',
              }}
            />
            Object will use this group color
            {selectedLevelChanger ? ` · ${selectedLevelChanger}` : ''}
          </div>
        )}
      </div>
      <div className="field">
        <label>Title</label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {(() => {
        const host =
          selectedFeature && isGateHostFeature(selectedFeature)
            ? selectedFeature
            : selectedFeature && String(selectedFeature.properties?.type) === 'gate'
              ? featuresRef.current.find(
                  (f) =>
                    featureIdOf(f) ===
                    String(selectedFeature.properties?.host_feature_id || ''),
                )
              : null
        if (!host) return null
        const hostId = featureIdOf(host)
        const gates = featuresRef.current.filter(
          (g) =>
            String(g.properties?.type) === 'gate' &&
            String(g.properties?.host_feature_id || '') === hostId,
        )
        return (
          <div className="rounded-lg border border-[var(--border)] p-3 space-y-2 text-sm">
            <div className="font-medium">
              Gates on this unit: <strong>{gates.length}</strong>
            </div>
            <p className="muted m-0 text-xs">
              Visitor routes only start/end at gates. No gates → no route.
            </p>
            {gates.length > 0 && (
              <ul className="m-0 p-0 list-none space-y-1">
                {gates.map((g, i) => {
                  const gid = featureIdOf(g)
                  return (
                    <li key={gid || i} className="flex items-center gap-2">
                      <button
                        type="button"
                        className="btn secondary flex-1 text-left text-xs"
                        onClick={() => {
                          applySelection(gid)
                          setTool('select')
                          setHelp('Selected gate. Press Delete or use Remove.')
                        }}
                      >
                        Gate {i + 1}
                        {gid === selectedServerId ? ' · selected' : ''}
                      </button>
                      <button
                        type="button"
                        className="btn danger text-xs"
                        onClick={() => void onDeleteGate(gid)}
                      >
                        Remove
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            <button
              type="button"
              className="btn secondary w-full"
              onClick={() => {
                applySelection(hostId)
                setTool('gate')
              }}
            >
              Add gate on edge
            </button>
          </div>
        )
      })()}
      {corridorCount === 0 && (
        <p className="muted text-sm m-0 rounded-lg border border-dashed border-[var(--border)] p-3">
          No walkable floor on this level yet. Draw with <strong>Curve</strong> (close the shape)
          or optional <strong>Walk corridor</strong> / <strong>Walk curve</strong> lines.
        </p>
      )}
      {pathLineCount > 0 && (
        <button
          type="button"
          className="btn secondary w-full"
          onClick={() => void onDeleteAllCorridorsOnFloor()}
        >
          Delete all walk corridors on floor ({pathLineCount})
        </button>
      )}
      {selectedServerId && (
        <div className="rounded-lg border border-[var(--border)] p-3 space-y-2">
          <div className="text-sm font-medium">Selected object</div>
          <p className="muted text-xs m-0 break-all">{selectedServerId}</p>
          <p className="muted text-xs m-0">
            Type: {selectedIsWalkable ? 'Walkable floor' : selectedType}
          </p>
          {selectedIsWalkable && (
            <p className="text-xs m-0 text-[var(--accent)]">
              Visitors can walk inside this shape
            </p>
          )}
          {selectedIsCorridor && (
            <p className="text-xs m-0 text-[var(--accent)]">
              Corridor · used for directions (path-network / class=path)
            </p>
          )}
          {isSelectedLevelChanger && (
            <div className="field space-y-1">
              <label>Pair code</label>
              <input
                value={pairCode}
                onChange={(e) => setPairCode(e.target.value)}
                placeholder="e.g. 1 or E1"
              />
              <p className="muted text-xs m-0">
                Same code on this {selectedLevelChanger?.toLowerCase()} and its partner on another
                floor (e.g. both use <strong>1</strong>). Then click <strong>Save properties</strong>.
              </p>
              {selectedType !== 'elevator' &&
                selectedType !== 'stairs' &&
                selectedType !== 'escalator' && (
                  <p className="text-xs m-0 text-amber-400">
                    Type is still “{selectedType}”. Click <strong>Save properties</strong> to turn it
                    into {selectedLevelChanger}.
                  </p>
                )}
              {pairCode.trim() && (
                <p className="muted text-xs m-0">
                  On this floor with code “{pairCode.trim()}”:{' '}
                  {
                    featuresRef.current.filter((f) => {
                      const t = String(f.properties?.type || '')
                      if (t !== 'elevator' && t !== 'stairs' && t !== 'escalator') return false
                      return String(f.properties?.pair_code || '') === pairCode.trim()
                    }).length
                  }{' '}
                  · look for the same code on other floors after Save
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => void onUpdateSelected()}>
              Save properties
            </button>
            <button type="button" className="btn danger" onClick={() => void onDeleteSelected()}>
              Delete
            </button>
          </div>
          {selectedLogoUrl ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2">
                <img
                  src={selectedLogoUrl}
                  alt=""
                  className="h-8 w-8 rounded object-contain bg-white/10"
                />
                <span className="text-xs muted">Store logo</span>
              </div>
              {!logoEditing ? (
                <button type="button" className="btn secondary" onClick={startLogoEdit}>
                  Edit logo
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="muted text-xs m-0">
                    Same controls as Trace overlay: drag to move, corner handles to resize, top
                    handle to rotate. Size stays fixed on the map when you zoom.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn" onClick={() => void saveLogoPlacement()}>
                      Save logo
                    </button>
                    <button type="button" className="btn secondary" onClick={fitLogoNow}>
                      Fit to unit
                    </button>
                    <button type="button" className="btn secondary" onClick={cancelLogoEdit}>
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="muted text-xs m-0">
              Assign a store with a logo to place branding on this unit.
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn secondary ${tool === t.id ? 'outline outline-2 outline-[var(--accent)]' : ''}`}
            onClick={() => setTool(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="muted text-sm">{help}</p>
      <div
        className="studio-metrics rounded-lg border border-[var(--border)] p-3 text-sm leading-relaxed bg-black/25"
        dangerouslySetInnerHTML={{ __html: metricsHtml }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn secondary"
          disabled={!canUndo}
          title="Ctrl+Z"
          onClick={() => void undoStudio()}
        >
          Undo
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={!canRedo}
          title="Ctrl+Y"
          onClick={() => void redoStudio()}
        >
          Redo
        </button>
        <button type="button" className="btn" onClick={() => void onSave()}>
          Save drawing
        </button>
        <button
          type="button"
          className="btn secondary"
          onClick={() => {
            pushHistory()
            drawRef.current?.clear()
            curveNodes.current = []
            syncCurvePreview()
            setMetricsHtml('Draw a curve to see length, angle, and straight vs curved tips.')
            setFloatTip(null)
            pushHistory()
          }}
        >
          Clear draft
        </button>
      </div>
      <div className="field">
        <label>Trace overlay (local only)</label>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null
            setOverlayFile(f)
            setAdjustOverlay(Boolean(f))
            setHelp(
              f
                ? 'Overlay is locked to map location. Use Adjust to move/resize/rotate, then draw.'
                : help,
            )
          }}
        />
      </div>
      <div className="field">
        <label>Opacity {overlayOpacity}%</label>
        <input
          type="range"
          min={5}
          max={100}
          value={overlayOpacity}
          onChange={(e) => setOverlayOpacity(Number(e.target.value))}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`btn secondary ${adjustOverlay ? 'outline outline-2 outline-[var(--accent)]' : ''}`}
          disabled={!overlayFile}
          onClick={() => setAdjustOverlay((v) => !v)}
        >
          Adjust overlay
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={!overlayFile}
          onClick={() => setOverlayFitKey((k) => k + 1)}
        >
          Fit to view
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={!overlayFile}
          onClick={() => {
            setOverlayFile(null)
            setAdjustOverlay(false)
          }}
        >
          Remove overlay
        </button>
      </div>
    </div>
  )

  const mapPane = (
    <div
      className={`relative rounded-xl overflow-hidden border border-[var(--border)] w-full bg-[#5a5a5a] ${
        studioFullscreen ? 'h-full min-h-0' : 'h-[70vh] min-h-[420px]'
      }`}
    >
      <div ref={mapRef} className="h-full w-full min-h-[420px]" />
      {floatTip && (
        <div
          className="pointer-events-none absolute z-10 max-w-[240px] rounded-md border border-[#fbb03b] bg-[rgba(15,15,18,0.92)] px-2.5 py-1.5 text-xs text-white leading-snug shadow-lg"
          style={{ left: floatTip.x, top: floatTip.y, transform: 'translate(12px, 12px)' }}
        >
          {floatTip.text}
        </div>
      )}
      <div className="studio-metrics pointer-events-none absolute left-3 top-3 z-10 max-w-[280px] rounded-lg border border-[var(--border)] bg-[rgba(0,0,0,0.75)] px-3 py-2 text-xs text-white leading-relaxed backdrop-blur-sm">
        <div className="mb-1 text-[10px] uppercase tracking-wide text-[#fbb03b]">Metrics</div>
        <div dangerouslySetInnerHTML={{ __html: metricsHtml }} />
      </div>
      <MapTraceOverlay
        map={mapInstance}
        file={overlayFile}
        opacity={overlayOpacity}
        adjusting={adjustOverlay}
        fitKey={overlayFitKey}
      />
      <LogoEditControls
        map={mapInstance}
        draft={logoEditing ? logoDraft : null}
        onChange={onLogoCornersChange}
      />
    </div>
  )

  return (
    <div
      className={
        studioFullscreen
          ? 'fixed inset-0 z-[100] flex flex-col bg-[var(--bg)] p-3'
          : ''
      }
    >
      {!studioFullscreen && (
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl font-semibold m-0 mb-2">Map Studio</h1>
            <p className="muted text-sm mt-0 mb-0">
              Trace overlay stays locked to map coordinates (local file only). Clear it after Save.
            </p>
          </div>
          <button
            type="button"
            className="btn secondary shrink-0"
            onClick={() => setStudioFullscreen(true)}
          >
            Full screen
          </button>
        </div>
      )}
      <div
        className={
          studioFullscreen
            ? 'grid grid-cols-[320px_1fr] gap-3 min-h-0 flex-1 h-full'
            : 'grid grid-cols-[300px_1fr] gap-4 min-h-[70vh]'
        }
      >
        {sidebar}
        {mapPane}
      </div>
    </div>
  )
}
