import { useQuery } from '@tanstack/react-query'
import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  TerraDraw,
  TerraDrawPointMode,
  TerraDrawPolygonMode,
  TerraDrawLineStringMode,
  TerraDrawSelectMode,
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
import {
  featureIdOf,
  findOverlappingAreaFeature,
  isGateHostFeature,
  snapToRing,
} from './geometry'
import {
  LogoEditControls,
  centerOf,
  featureCentroid,
  featureRing,
  fitLogoToUnit,
  installLogoStackKeeper,
  parseLogoCorners,
  raiseLogoLayers,
  resolveLogoUrl,
  syncFeatureLogos,
  type LogoCorners,
  type LogoDraft,
  type LogoStoreLookup,
} from './logos'
import { StudioLogosOverlay } from './StudioLogosOverlay'
import { MapTraceOverlay } from './TraceOverlay'
import { StudioHistory, reconcileFeatures, type StudioHistorySnap } from './studioHistory'
import { buildLevelChangerSteps } from './levelChangerMesh'

type Tool = 'select' | 'point' | 'polygon' | 'line' | 'gate'

function isStaticClickTool(t: Tool): boolean {
  return t === 'select' || t === 'gate'
}

const emptyFc = (): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: [] })

export function MapStudioPage() {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapObj = useRef<MapLibreMap | null>(null)
  const drawRef = useRef<TerraDraw | null>(null)
  /** Hold Space + drag to pan without leaving the draw tool. */
  const spacePanRef = useRef(false)
  const savingRef = useRef(false)
  const toolRef = useRef<Tool>('select')
  const selectedIdRef = useRef<string | null>(null)
  const metaRef = useRef({
    level: 0,
    floorId: '',
    storeId: '',
    facilityId: '',
    title: '',
    type: 'shop',
  })

  const featuresRef = useRef<GeoJSON.Feature[]>([])
  const logoDraftRef = useRef<LogoDraft | null>(null)
  const historyRef = useRef(new StudioHistory())
  /** Bumps on each floor load so a slow earlier request cannot overwrite a newer floor. */
  const loadSeqRef = useRef(0)

  const [logoFeatures, setLogoFeatures] = useState<GeoJSON.Feature[]>([])
  function publishLogoFeatures(features: GeoJSON.Feature[]) {
    featuresRef.current = features
    setLogoFeatures(features)
  }
  const [historyTick, setHistoryTick] = useState(0)

  const [tool, setTool] = useState<Tool>('select')
  const [level, setLevel] = useState(0)
  const [floorId, setFloorId] = useState('')
  const [storeId, setStoreId] = useState('')
  const [facilityId, setFacilityId] = useState('')
  const [title, setTitle] = useState('')
  const [help, setHelp] = useState('Select a tool and draw on the map.')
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
  metaRef.current = { level, floorId, storeId, facilityId, title, type: selectedType }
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
      publishLogoFeatures(snap.features)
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
      await syncLogosNow(map, logoDraftRef.current)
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
      'existing-dead-zone-border',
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

  const logoByStoreId: LogoStoreLookup = useMemo(
    () => Object.fromEntries((ctx?.stores || []).map((s) => [s.id, resolveLogoUrl(s.logo_url)])),
    [ctx?.stores],
  )
  const logoByFacilityId: LogoStoreLookup = useMemo(
    () =>
      Object.fromEntries(
        (ctx?.facilities || []).map((f) => [f.id, resolveLogoUrl(f.icon_url)]),
      ),
    [ctx?.facilities],
  )

  function syncLogosNow(map: MapLibreMap, draft: LogoDraft | null = logoDraftRef.current) {
    return syncFeatureLogos(map, featuresRef.current, draft, logoByStoreId)
  }

  function isLevelChangerType(t: string): boolean {
    return t === 'elevator' || t === 'stairs' || t === 'escalator'
  }

  const selectedLevelChanger = isLevelChangerType(selectedType)
    ? selectedType.charAt(0).toUpperCase() + selectedType.slice(1)
    : null

  const isSelectedLevelChanger = Boolean(selectedLevelChanger)

  const selectedFeature = selectedServerId
    ? featuresRef.current.find((f) => String(f.id ?? f.properties?.id) === selectedServerId)
    : null
  const selectedLogoUrl =
    (selectedFeature?.properties?.logo_url as string | undefined) ||
    (selectedFeature?.properties?.facility_icon_url as string | undefined) ||
    ctx?.stores.find((s) => s.id === (selectedFeature?.properties?.store_id || storeId))
      ?.logo_url ||
    ctx?.facilities?.find((f) => f.id === (selectedFeature?.properties?.facility_id || facilityId))
      ?.icon_url ||
    null

  function featureImageUrl(f: GeoJSON.Feature): string | null {
    const p = f.properties || {}
    const sid = String(p.store_id ?? '')
    const fid = String(p.facility_id ?? '')
    return resolveLogoUrl(
      (p.logo_url as string | undefined) ||
        (p.facility_icon_url as string | undefined) ||
        (sid ? logoByStoreId[sid] : null) ||
        (fid ? logoByFacilityId[fid] : null) ||
        null,
    )
  }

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
          void syncLogosNow(map, null)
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
    setFacilityId(p.facility_id ? String(p.facility_id) : '')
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

  /**
   * Reload map data whenever MapLibre is ready and the selected floor changes.
   */
  useEffect(() => {
    const map = mapInstance
    if (!map || !floorId) return

    const fl = ctx?.floors.find((f) => f.id === floorId)
    const lvl = fl != null ? Number(fl.level) : level

    const run = () => {
      if (selectedIdRef.current) applySelection(null)
      void loadExisting(map, { floorId, level: lvl }, { history: 'reset' }).then(() => {
        setHelp(
          `Floor “${fl?.name || floorId}” — ${featuresRef.current.length} objects loaded.`,
        )
      })
    }

    if (map.isStyleLoaded()) {
      run()
      return
    }

    const onLoad = () => run()
    map.once('load', onLoad)
    // Style sometimes already idle without firing again — also try next frames
    const t = window.setTimeout(() => {
      if (map.isStyleLoaded()) run()
    }, 100)
    return () => {
      map.off('load', onLoad)
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapInstance, floorId])

  // When catalog logos / facility icons become available, paint them for the current floor
  useEffect(() => {
    const map = mapObj.current
    if (!map?.isStyleLoaded() || !featuresRef.current.length) return
    if (!ctx?.stores?.length && !ctx?.facilities?.length) return
    const enriched = featuresRef.current.map((f) => {
      const url = featureImageUrl(f)
      if (!url || !f.properties) return f
      return { ...f, properties: { ...f.properties, logo_url: f.properties.logo_url || url } }
    })
    publishLogoFeatures(enriched)
    void syncLogosNow(map, logoDraftRef.current).then(() => raiseLogoLayers(map))
  }, [ctx?.stores, ctx?.facilities, logoByStoreId, logoByFacilityId])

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
    let uninstallLogoKeeper: (() => void) | null = null
    const pendingTimers: number[] = []

    const boot = () => {
      if (cancelled || !container || mapObj.current) return

      map = new maplibregl.Map({
        container,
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
              id: 'existing-point-hit',
              type: 'circle',
              source: 'existing',
              filter: ['==', ['get', 'type'], 'gate'],
              paint: {
                'circle-radius': 16,
                'circle-opacity': 0,
              },
            },
          ],
        },
        center: [place.lng, place.lat],
        zoom: 17,
        pitch: 40,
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
          ],
        })
        draw.start()
        draw.setMode('static')
        drawRef.current = draw
        // Native grab-cursor pan fights drawing/selection — pan only via Space+drag
        map.dragPan.disable()
        uninstallLogoKeeper = installLogoStackKeeper(map)
        raiseExistingLayers(map)
        // Floor features load via the [mapInstance, floorId] effect — do not race here
        requestAnimationFrame(() => {
          if (cancelled || !map) return
          map.resize()
          raiseLogoLayers(map)
        })
        pendingTimers.push(
          window.setTimeout(() => {
            if (cancelled) return
            mapObj.current?.resize()
            if (mapObj.current) raiseLogoLayers(mapObj.current)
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
      uninstallLogoKeeper?.()
      drawRef.current?.stop()
      drawRef.current = null
      map?.remove()
      mapObj.current = null
      setMapInstance(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.place?.lng, ctx?.place?.lat])

  useEffect(() => {
    const draw = drawRef.current
    if (!draw) return
    if (tool === 'gate') {
      draw.setMode('static')
      setHelp(
        'Gate: select a shop/unit first, then click its edge to place entrance gates (multiple allowed). Routes only use gates.',
      )
      return
    }
    const modeMap: Record<Exclude<Tool, 'gate'>, string> = {
      // static so map click can hit saved corridors / shapes
      select: 'static',
      point: 'point',
      polygon: 'polygon',
      line: 'linestring',
    }
    draw.setMode(modeMap[tool as Exclude<Tool, 'gate'>])
    if (tool === 'select') {
      setHelp('Select: click a walk corridor (dashed line) or shape, then Delete / Backspace')
    } else if (tool === 'polygon') {
      setHelp('Polygon: click vertices · click the first point (cyan) to close & auto-save · Space+drag pans')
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
              facility_id: null,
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
        const g = feature.geometry
        const isArea =
          g.type === 'Polygon' ||
          (feature.geometry as GeoJSON.Geometry).type === 'MultiPolygon'
        if (isArea) {
          const hit = findOverlappingAreaFeature(g, featuresRef.current, {
            level: metaRef.current.level,
          })
          if (hit) {
            const msg =
              'Cannot save — shape overlaps another object. Adjust the polygon so it does not intersect.'
            setHelp(msg)
            alert(msg)
            return
          }
        }
        savingRef.current = true
        try {
          await persistGeometry(feature.geometry, { clearOverlay: false, clearTitle: true })
          if (draw.hasFeature(id)) draw.removeFeatures([id])
          setHelp('Saved. Click to start the next shape.')
        } catch (err) {
          if (err instanceof Error && err.message === 'OVERLAP') {
            const msg =
              'Cannot save — shape overlaps another object. Adjust so boundaries do not cross.'
            setHelp(msg)
            alert(msg)
          } else {
            setHelp('Save failed — fix and use Save drawing, or try again.')
          }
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
    target: { level?: number; floorId?: string } | number,
    opts: { history?: 'reset' | 'push' | 'none' } = { history: 'none' },
  ) {
    const floorKey =
      typeof target === 'number'
        ? undefined
        : (target.floorId || floorId || '').trim() || undefined
    const lvl =
      typeof target === 'number'
        ? target
        : target.level != null
          ? Number(target.level)
          : level

    const seq = ++loadSeqRef.current

    let fc: GeoJSON.FeatureCollection
    try {
      fc = await fetchStudioFeatures({
        floorId: floorKey,
        level: Number.isFinite(lvl) ? lvl : undefined,
      })
    } catch (err) {
      if (seq !== loadSeqRef.current) return
      console.warn('[studio] floor load failed', err)
      setHelp('Failed to load floor features — check API / login.')
      return
    }
    if (seq !== loadSeqRef.current) return

    try {
      if (!map.getStyle()) return
    } catch {
      return
    }

    // Clear drafts only after we have a successful response (avoids blank map on races)
    try {
      drawRef.current?.clear()
    } catch {
      /* ignore */
    }

    const raw = Array.isArray(fc?.features) ? fc.features : []
    featuresRef.current = raw
    const normalized: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: raw.map((f) => {
        const id = String(f.id ?? f.properties?.id ?? '')
        return {
          ...f,
          id,
          properties: { ...(f.properties || {}), id },
        }
      }),
    }
    const enriched = normalized.features.map((f) => {
      const url = featureImageUrl(f)
      if (!url || !f.properties) return f
      return { ...f, properties: { ...f.properties, logo_url: url } }
    })
    if (seq !== loadSeqRef.current) return

    publishLogoFeatures(enriched)
    setCorridorCount(
      enriched.filter((f) => {
        const p = f.properties || {}
        return (
          p.class === 'path' ||
          p.type === 'path-network' ||
          p.type === 'routing' ||
          f.geometry?.type === 'LineString' ||
          f.geometry?.type === 'MultiLineString'
        )
      }).length,
    )
    setPathLineCount(
      enriched.filter((f) => {
        const p = f.properties || {}
        return (
          p.class === 'path' ||
          p.type === 'path-network' ||
          p.type === 'routing' ||
          f.geometry?.type === 'LineString' ||
          f.geometry?.type === 'MultiLineString'
        )
      }).length,
    )

    const src = map.getSource('existing') as maplibregl.GeoJSONSource | undefined
    if (!src) {
      setHelp('Map source missing — refresh the page.')
      return
    }
    src.setData({ type: 'FeatureCollection', features: enriched })
    const stepsSrc = map.getSource('level-changer-steps') as maplibregl.GeoJSONSource | undefined
    stepsSrc?.setData(buildLevelChangerSteps(enriched))
    await syncLogosNow(map, logoDraftRef.current)
    if (seq !== loadSeqRef.current) return
    raiseLogoLayers(map)
    try {
      map.triggerRepaint()
    } catch {
      /* ignore */
    }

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
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool, selectedServerId, selectedType])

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
      facility_id?: string | null
      title?: string | null
    } = {},
  ) {
    const { level: lvl, floorId: fid, storeId: sid, facilityId: facId, title: ttl } = metaRef.current
    let type = opts.type || 'shop'
    if (!opts.type) {
      if (geometry.type === 'Point') type = 'poi'
      if (geometry.type === 'LineString' || geometry.type === 'MultiLineString') type = 'path-network'
      // Polygons use the currently selected type from the sidebar (shop / elevator / …)
      if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') {
        type = metaRef.current.type || 'shop'
      }
    }

    if (geometry.type === 'Polygon' || geometry.type === 'MultiPolygon') {
      const hit = findOverlappingAreaFeature(geometry, featuresRef.current, {
        level: lvl,
      })
      if (hit) {
        throw new Error('OVERLAP')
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
        : type === 'shop'
          ? sid || null
          : null

    const facilityForSave =
      opts.facility_id !== undefined
        ? opts.facility_id
        : type === 'facilities'
          ? facId || null
          : null

    const facilityName =
      facilityForSave && ctx?.facilities
        ? ctx.facilities.find((f) => f.id === facilityForSave)?.name
        : undefined
    const titleForSave =
      opts.title !== undefined
        ? opts.title
        : ttl || facilityName || null

    const saved = (await saveStudioFeature({
      type,
      class:
        type === 'path-network'
          ? 'path'
          : type === 'gate'
            ? 'gate'
            : null,
      usecase:
        type === 'path-network' || type === 'gate' ? 'routing' : undefined,
      level: lvl,
      floor_id: fid || null,
      store_id: storeForSave,
      facility_id: facilityForSave,
      title: titleForSave,
      x,
      y,
      geometry,
      placement_status: 'placed',
      properties_extra: opts.properties_extra,
      metadata:
        x != null && y != null && (type === 'shop' || type === 'facilities')
          ? { logo: { lng: x, lat: y, size: type === 'facilities' ? 0.4 : 0.45 } }
          : undefined,
    })) as GeoJSON.Feature

    if (opts.clearTitle !== false) setTitle('')
    if (opts.clearOverlay) {
      setOverlayFile(null)
      setAdjustOverlay(false)
    }
    if (opts.reload !== false && mapObj.current) {
      await loadExisting(mapObj.current, { floorId: metaRef.current.floorId || fid, level: lvl })
    }

    const savedId = String(saved?.id ?? saved?.properties?.id ?? '')
    if (savedId && opts.select !== false) {
      applySelection(savedId)
      if (!opts.stayOnTool) setTool('select')
      const hasLogo = Boolean(
        saved?.properties?.logo_url ||
          saved?.properties?.facility_icon_url ||
          ctx?.stores.find((s) => s.id === sid)?.logo_url ||
          (facId ? ctx?.facilities?.find((f) => f.id === facId)?.icon_url : null),
      )
      if (hasLogo) {
        setHelp('Saved. Icon/logo appears on the unit — click “Edit logo” to move or resize.')
      }
    }

    return saved
  }

  async function onSave() {
    const draw = drawRef.current
    const feats = (draw?.getSnapshot() || []).filter((f) => f.geometry)
    if (!feats.length) {
      alert('Draw something first')
      return
    }
    if (savingRef.current) return
    savingRef.current = true
    try {
      let savedCount = 0
      let skippedOverlap = 0
      for (const f of feats) {
        try {
          await persistGeometry(f.geometry, {
            clearOverlay: false,
            clearTitle: true,
            reload: false,
            select: false,
          })
          savedCount += 1
        } catch (err) {
          if (err instanceof Error && err.message === 'OVERLAP') {
            skippedOverlap += 1
            continue
          }
          throw err
        }
      }
      if (savedCount > 0) draw?.clear()
      setOverlayFile(null)
      setAdjustOverlay(false)
      if (mapObj.current && savedCount > 0) {
        await loadExisting(mapObj.current, { floorId, level }, { history: 'push' })
      }
      if (skippedOverlap && !savedCount) {
        const msg =
          'Cannot save — shape(s) overlap other objects. Adjust so they do not intersect.'
        setHelp(msg)
        alert(msg)
      } else if (skippedOverlap) {
        const msg = `Saved ${savedCount}; skipped ${skippedOverlap} overlapping shape(s).`
        setHelp(msg)
        alert(msg)
      } else {
        setHelp(
          savedCount === 1
            ? 'Saved 1 drawing (including walk corridors).'
            : `Saved ${savedCount} drawings (including walk corridors).`,
        )
      }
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
      const lng = Number(props.logo_lng ?? props.x)
      const lat = Number(props.logo_lat ?? props.y)
      const seedFacilityLogo =
        type === 'facilities' &&
        facilityId &&
        !props.logo_corners &&
        Number.isFinite(lng) &&
        Number.isFinite(lat)

      await updateStudioFeature(selectedServerId, {
        type,
        class: isCorridor ? 'path' : null,
        floor_id: floorId || null,
        level: fl?.level ?? level,
        store_id: type === 'shop' ? storeId || null : null,
        facility_id: type === 'facilities' ? facilityId || null : null,
        title: title || null,
        placement_status: 'placed',
        ...(seedFacilityLogo
          ? { metadata: { logo: { lng, lat, size: 0.4 } } }
          : {}),
        ...(isChanger || Object.keys(properties_extra).length
          ? { properties_extra }
          : {}),
      })
      if (mapObj.current) await loadExisting(mapObj.current, { floorId: fl?.id || floorId, level: fl?.level ?? level })
      setSelectedType(type)
      setHelp(
        type === 'facilities' && facilityId
          ? 'Saved. Facility icon shows on the map (from the Facilities list).'
          : isChanger && pairCode.trim()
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
    const imageUrl =
      resolveLogoUrl(
        (p.logo_url as string | undefined) ||
          (p.facility_icon_url as string | undefined) ||
          ctx?.stores.find((s) => s.id === String(p.store_id || storeId))?.logo_url ||
          ctx?.facilities?.find((fac) => fac.id === String(p.facility_id || facilityId))
            ?.icon_url ||
          null,
      )
    if (!imageUrl) {
      setHelp(
        selectedType === 'facilities'
          ? 'This facility has no icon — upload one on the Facilities page first.'
          : 'This store has no logo — upload one on the Stores page first.',
      )
      return
    }

    f.properties = { ...p, logo_url: imageUrl }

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
      logoUrl: imageUrl,
      ring,
    }

    setTool('select')
    setLogoDraft(draft)
    setLogoEditing(true)
    logoDraftRef.current = draft
    const c = centerOf(corners)
    map.easeTo({ center: c, duration: 350 })
    setHelp(
      'Logo edit: drag body to move · corner handles to resize · top handle to rotate (same as Trace overlay)',
    )
  }

  async function saveLogoPlacement() {
    if (!selectedServerId || !logoDraft) return
    const [lng, lat] = centerOf(logoDraft.corners)
    const savedCorners = logoDraft.corners
    const savedUrl = resolveLogoUrl(logoDraft.logoUrl)
    try {
      const saved = (await updateStudioFeature(selectedServerId, {
        metadata: {
          logo: {
            corners: savedCorners,
            lng,
            lat,
            size: 0.55,
          },
        },
        x: lng,
        y: lat,
      })) as GeoJSON.Feature

      // Patch local feature immediately so reload sync can't drop the logo
      const local = featuresRef.current.find(
        (feat) => String(feat.id ?? feat.properties?.id) === selectedServerId,
      )
      if (local) {
        const props = { ...(local.properties || {}) } as Record<string, unknown>
        const meta = {
          ...((props.metadata as Record<string, unknown> | undefined) || {}),
          logo: { corners: savedCorners, lng, lat, size: 0.55 },
        }
        local.properties = {
          ...props,
          ...((saved?.properties as Record<string, unknown>) || {}),
          logo_url: savedUrl || props.logo_url || (saved?.properties as { logo_url?: string })?.logo_url,
          logo_corners: savedCorners,
          logo_lng: lng,
          logo_lat: lat,
          logo_size: 0.55,
          metadata: meta,
        }
        publishLogoFeatures([...featuresRef.current])
      }

      setLogoEditing(false)
      setLogoDraft(null)
      logoDraftRef.current = null
      if (mapObj.current) {
        await loadExisting(mapObj.current, { floorId, level })
      }
      setHelp('Logo saved on top of the object.')
    } catch {
      setHelp('Logo save failed.')
    }
  }

  function cancelLogoEdit() {
    setLogoEditing(false)
    setLogoDraft(null)
    logoDraftRef.current = null
    if (mapObj.current) void syncLogosNow(mapObj.current, null)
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
      if (mapObj.current) await loadExisting(mapObj.current, { floorId, level }, { history: 'push' })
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
      if (mapObj.current) await loadExisting(mapObj.current, { floorId, level }, { history: 'push' })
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
      if (mapObj.current) await loadExisting(mapObj.current, { floorId, level }, { history: 'push' })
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
  ]

  const selectedIsCorridor =
    selectedType === 'path-network' ||
    selectedType === 'routing' ||
    (selectedFeature?.properties as { class?: string } | undefined)?.class === 'path' ||
    selectedFeature?.geometry?.type === 'LineString' ||
    selectedFeature?.geometry?.type === 'MultiLineString'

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
          value={floorId || ''}
          onChange={(e) => {
            const nextId = e.target.value
            const fl = ctx?.floors.find((f) => f.id === nextId)
            applySelection(null)
            setFloorId(nextId)
            if (fl) setLevel(Number(fl.level))
            // Reload is handled by the [mapInstance, floorId] effect
          }}
        >
          {!floorId && <option value="">Select floor…</option>}
          {(ctx?.floors || []).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} · level {f.level}
            </option>
          ))}
        </select>
        {floorId && (
          <p className="muted text-xs m-0 mt-1">
            Showing:{' '}
            <strong>
              {ctx?.floors.find((f) => f.id === floorId)?.name || floorId}
            </strong>
          </p>
        )}
      </div>
      <div className="field">
        <label>Object type</label>
        <select
          value={selectedType}
          onChange={(e) => {
            const next = e.target.value
            setSelectedType(next)
            if (next !== 'shop') setStoreId('')
            if (next !== 'facilities') setFacilityId('')
          }}
        >
          <option value="shop">Shop unit</option>
          <option value="facilities">Facility</option>
          <option value="elevator">Elevator</option>
          <option value="escalator">Escalator</option>
          <option value="stairs">Stairs</option>
        <option value="poi">POI</option>
          <option value="dead-zone">Dead zone (not walkable)</option>
          <option value="path-network">Path / corridor</option>
          {/* Legacy types kept only so existing features remain editable */}
          {selectedType === 'dining' ? <option value="dining">Dining (legacy)</option> : null}
          {selectedType === 'entertainment' ? (
            <option value="entertainment">Entertainment (legacy)</option>
          ) : null}
        </select>
        <p className="muted text-xs m-0 mt-1">
          Map role only. Link a <strong>Shop</strong> or <strong>Facility</strong> from the catalog.
          Elevator / Escalator / Stairs show circular icons. Dead zones block routes and can have a
          title. Elevators need the same pair code on both floors.
        </p>
      </div>
      {selectedType === 'dead-zone' ? (
        <p className="muted text-xs m-0 rounded-lg border border-dashed border-[var(--border)] p-3">
          Dead zones are not walkable — routing will not cut through them. Set a <strong>Title</strong>{' '}
          (optional) to label the area on the visitor map.
        </p>
      ) : null}
      {selectedType === 'shop' ? (
        <div className="field">
          <label>Shop (optional)</label>
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">— none —</option>
            {(ctx?.stores || []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {selectedType === 'facilities' ? (
        <div className="field">
          <label>Facility (from list)</label>
          <select
            value={facilityId}
            onChange={(e) => {
              const id = e.target.value
              setFacilityId(id)
              const name = ctx?.facilities?.find((f) => f.id === id)?.name
              if (name && !title.trim()) setTitle(name)
            }}
          >
            <option value="">— none —</option>
            {(ctx?.facilities || []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <p className="muted text-xs m-0 mt-1">
            Create items under Admin → Facilities, then link them here.
          </p>
        </div>
      ) : null}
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
          No walk corridors on this floor yet. Draw with <strong>Walk corridor</strong>.
        </p>
      )}
      {/* {pathLineCount > 0 && (
        <button
          type="button"
          className="btn secondary w-full"
          onClick={() => void onDeleteAllCorridorsOnFloor()}
        >
          Delete all walk corridors on floor ({pathLineCount})
        </button>
      )} */}
      {selectedServerId && (
        <div className="rounded-lg border border-[var(--border)] p-3 space-y-2">
          <div className="text-sm font-medium">Selected object</div>
          <p className="muted text-xs m-0 break-all">{selectedServerId}</p>
          <p className="muted text-xs m-0">Type: {selectedType}</p>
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
                <span className="text-xs muted">
                  {selectedType === 'facilities' ? 'Facility icon' : 'Shop logo'}
                </span>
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
              {selectedType === 'facilities'
                ? facilityId
                  ? 'This facility has no icon yet — upload one on Facilities, then Save properties.'
                  : 'Link a Facility with an icon, then Save properties to show it on the map.'
                : storeId
                  ? 'This shop has no logo yet — upload one on the Shops page, Save properties, then Edit logo.'
                  : 'Assign a shop with a logo, then Save properties to place branding on this unit.'}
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
      <MapTraceOverlay
        map={mapInstance}
        file={overlayFile}
        opacity={overlayOpacity}
        adjusting={adjustOverlay}
        fitKey={overlayFitKey}
      />
      <StudioLogosOverlay
        map={mapInstance}
        features={logoFeatures}
        logoByStoreId={logoByStoreId}
        logoByFacilityId={logoByFacilityId}
        draft={logoEditing ? logoDraft : null}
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
