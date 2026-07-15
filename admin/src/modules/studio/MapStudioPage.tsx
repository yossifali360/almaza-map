import { useQuery } from '@tanstack/react-query'
import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { TerraDraw } from 'terra-draw'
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
  centerOf,
  featureCentroid,
  featureRing,
  fitLogoToUnit,
  parseLogoCorners,
  raiseLogoLayers,
  resolveLogoUrl,
  syncFeatureLogos,
  type LogoCorners,
  type LogoDraft,
  type LogoStoreLookup,
} from './logos'
import {
  describeCurveNodes,
  mirror,
  tessellateNodes,
  type CurveNode,
} from './curveMath'
import { emptyFc } from './mapStyle'
import { StudioHistory, reconcileFeatures, type StudioHistorySnap } from './studioHistory'
import { buildLevelChangerSteps } from './levelChangerMesh'
import { StudioSidebar } from './components/StudioSidebar'
import { StudioMapPane } from './components/StudioMapPane'
import { StudioPageChrome } from './components/StudioPageChrome'
import { useStudioMapBoot } from './hooks/useStudioMapBoot'
import { useStudioSpacePan } from './hooks/useStudioSpacePan'
import {
  CLOSE_PX,
  HIT_LAYERS,
  isBezierTool,
  isCorridorFeature,
  isLevelChangerType,
  type Tool,
} from './types'

function pixelDist(
  map: MapLibreMap,
  a: [number, number],
  b: [number, number],
): number {
  const pa = map.project({ lng: a[0], lat: a[1] })
  const pb = map.project({ lng: b[0], lat: b[1] })
  return Math.hypot(pa.x - pb.x, pa.y - pb.y)
}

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
      curveNodes: JSON.parse(JSON.stringify(curveNodes.current)) as CurveNode[],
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

      curveNodes.current = JSON.parse(JSON.stringify(snap.curveNodes || [])) as CurveNode[]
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

  useStudioMapBoot({
    mapRef,
    mapObj,
    drawRef,
    spacePanRef,
    place: ctx?.place,
    onReady: (map) => setMapInstance(map),
    onTeardown: () => setMapInstance(null),
  })

  useEffect(() => {
    const draw = drawRef.current
    if (!draw) return
    // Switching tools clears an in-progress Bézier draft
    curveNodes.current = []
    syncCurvePreview()
    setFloatTip(null)
    if (tool === 'gate') {
      draw.setMode('static')
      setHelp(
        'Gate: select a shop/unit first, then click its edge to place entrance gates (multiple allowed). Routes only use gates.',
      )
      return
    }
    if (isBezierTool(tool)) {
      draw.setMode('static')
      if (tool === 'curve') {
        setHelp(
          'Curve (closed shape): click anchors · Alt+drag handles · click cyan first point or Enter to close · saves as Object type (like Polygon)',
        )
      } else {
        setHelp(
          'Walk curve (corridor): click anchors · Alt+drag handles · Enter finishes · saves path-network centerline',
        )
      }
      return
    }
    const modeMap: Record<'select' | 'point' | 'polygon' | 'line', string> = {
      // static so map click can hit saved corridors / shapes
      select: 'static',
      point: 'point',
      polygon: 'polygon',
      line: 'linestring',
    }
    draw.setMode(modeMap[tool as Exclude<Tool, 'gate' | 'curve' | 'walk-curve'>])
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
  useStudioSpacePan(mapInstance, spacePanRef)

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
    setCorridorCount(enriched.filter((f) => isCorridorFeature(f)).length)
    setPathLineCount(enriched.filter((f) => isCorridorFeature(f)).length)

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
        return
      }

      if (!isBezierTool(tool) || typing) return
      if (e.key === 'Enter') {
        e.preventDefault()
        if (tool === 'curve') {
          if (curveNodes.current.length >= 3) void finishCurveClosed()
          else setHelp('Need 3+ points to close a curve shape')
        } else if (curveNodes.current.length >= 2) {
          void finishWalkCurve()
        } else {
          setHelp('Need 2+ points for a walk curve')
        }
      }
      if (e.key === 'Escape') {
        pushHistory()
        curveNodes.current = []
        syncCurvePreview()
        setFloatTip(null)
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

  function syncCurvePreview() {
    const map = mapObj.current
    if (!map) return
    const nodes = curveNodes.current
    const toolNow = toolRef.current
    let coords = tessellateNodes(nodes, 16)
    // Closed-ring preview for Curve (like polygon)
    if (toolNow === 'curve' && nodes.length >= 3 && coords.length >= 2) {
      const first = coords[0]
      const last = coords[coords.length - 1]
      if (first[0] !== last[0] || first[1] !== last[1]) {
        coords = [...coords, [first[0], first[1]]]
      }
    }
    const preview = map.getSource('curve-preview') as maplibregl.GeoJSONSource | undefined
    const handles = map.getSource('curve-handles') as maplibregl.GeoJSONSource | undefined
    if (!isBezierTool(toolNow) || !nodes.length) {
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
          closeTarget: toolNow === 'curve' && nodes.length >= 3 && i === 0 ? 1 : 0,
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
      setFloatTip((prev) =>
        desc.tip ? { text: desc.tip, x: prev?.x ?? 16, y: prev?.y ?? 16 } : null,
      )
    } else {
      setFloatTip(null)
    }
  }

  useEffect(() => {
    const map = mapInstance
    if (!map) return
    if (!isBezierTool(tool)) return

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
      if (!isBezierTool(toolRef.current)) return
      e.preventDefault()
      const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat]
      const alt = e.originalEvent.altKey || e.originalEvent.metaKey
      const t = toolRef.current

      // Curve: click near first point (≥3) → close as polygon
      if (t === 'curve' && !alt && curveNodes.current.length >= 3) {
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
  }, [tool, adjustOverlay, mapInstance])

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
    setFloatTip(null)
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
      setHelp('Need 3+ points to close a curve shape')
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
    setFloatTip(null)
    savingRef.current = true
    try {
      await persistGeometry(
        { type: 'Polygon', coordinates: [ring] },
        {
          clearOverlay: false,
          clearTitle: true,
          stayOnTool: true,
          select: false,
        },
      )
      pushHistory()
      setHelp('Curve shape saved. Click to start the next curved polygon.')
    } catch {
      setHelp('Save failed — try again.')
    } finally {
      savingRef.current = false
    }
  }

  async function onSave() {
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
    const isChanger = isLevelChangerType(type)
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
    const corridors = featuresRef.current.filter((f) => isCorridorFeature(f))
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

  // historyTick re-renders Undo/Redo enabled state
  const canUndo = historyTick >= 0 && historyRef.current.canUndo
  const canRedo = historyTick >= 0 && historyRef.current.canRedo

  function handleFloorChange(nextId: string) {
    const fl = ctx?.floors.find((f) => f.id === nextId)
    applySelection(null)
    setFloorId(nextId)
    if (fl) setLevel(Number(fl.level))
    // Reload is handled by the [mapInstance, floorId] effect
  }

  function handleSelectedTypeChange(next: string) {
    setSelectedType(next)
    if (next !== 'shop') setStoreId('')
    if (next !== 'facilities') setFacilityId('')
  }

  function handleFacilityIdChange(id: string) {
    setFacilityId(id)
    const name = ctx?.facilities?.find((f) => f.id === id)?.name
    if (name && !title.trim()) setTitle(name)
  }

  function handleSelectGate(gateId: string) {
    applySelection(gateId)
    setTool('select')
    setHelp('Selected gate. Press Delete or use Remove.')
  }

  function handleAddGateOnEdge(hostId: string) {
    applySelection(hostId)
    setTool('gate')
  }

  function handleClearDraft() {
    pushHistory()
    drawRef.current?.clear()
    curveNodes.current = []
    syncCurvePreview()
    setFloatTip(null)
    pushHistory()
  }

  function handleOverlayFileChange(file: File | null) {
    setOverlayFile(file)
    setAdjustOverlay(Boolean(file))
    setHelp(
      file
        ? 'Overlay is locked to map location. Use Adjust to move/resize/rotate, then draw.'
        : help,
    )
  }

  function handleAdjustOverlayToggle() {
    setAdjustOverlay((v) => !v)
  }

  function handleOverlayFitToView() {
    setOverlayFitKey((k) => k + 1)
  }

  function handleRemoveOverlay() {
    setOverlayFile(null)
    setAdjustOverlay(false)
  }

  const sidebar = (
    <StudioSidebar
      studioFullscreen={studioFullscreen}
      onExitFullscreen={() => setStudioFullscreen(false)}
      ctx={ctx}
      floorId={floorId}
      onFloorChange={handleFloorChange}
      selectedType={selectedType}
      onSelectedTypeChange={handleSelectedTypeChange}
      storeId={storeId}
      onStoreIdChange={setStoreId}
      facilityId={facilityId}
      onFacilityIdChange={handleFacilityIdChange}
      title={title}
      onTitleChange={setTitle}
      features={logoFeatures}
      selectedFeature={selectedFeature}
      selectedServerId={selectedServerId}
      corridorCount={corridorCount}
      pairCode={pairCode}
      onPairCodeChange={setPairCode}
      selectedLogoUrl={selectedLogoUrl}
      logoEditing={logoEditing}
      tool={tool}
      onToolChange={setTool}
      help={help}
      canUndo={canUndo}
      canRedo={canRedo}
      overlayFile={overlayFile}
      overlayOpacity={overlayOpacity}
      adjustOverlay={adjustOverlay}
      onDeleteGate={onDeleteGate}
      onSelectGate={handleSelectGate}
      onAddGateOnEdge={handleAddGateOnEdge}
      onUpdateSelected={onUpdateSelected}
      onDeleteSelected={onDeleteSelected}
      onStartLogoEdit={startLogoEdit}
      onSaveLogoPlacement={saveLogoPlacement}
      onFitLogoNow={fitLogoNow}
      onCancelLogoEdit={cancelLogoEdit}
      onUndo={undoStudio}
      onRedo={redoStudio}
      onSaveDrawing={onSave}
      onClearDraft={handleClearDraft}
      onOverlayFileChange={handleOverlayFileChange}
      onOverlayOpacityChange={setOverlayOpacity}
      onAdjustOverlayToggle={handleAdjustOverlayToggle}
      onOverlayFitToView={handleOverlayFitToView}
      onRemoveOverlay={handleRemoveOverlay}
    />
  )

  const mapPane = (
    <StudioMapPane
      mapRef={mapRef}
      mapInstance={mapInstance}
      studioFullscreen={studioFullscreen}
      overlayFile={overlayFile}
      overlayOpacity={overlayOpacity}
      adjustOverlay={adjustOverlay}
      overlayFitKey={overlayFitKey}
      logoFeatures={logoFeatures}
      logoByStoreId={logoByStoreId}
      logoByFacilityId={logoByFacilityId}
      logoEditing={logoEditing}
      logoDraft={logoDraft}
      onLogoCornersChange={onLogoCornersChange}
      floatTip={floatTip}
    />
  )

  return (
    <StudioPageChrome
      studioFullscreen={studioFullscreen}
      setStudioFullscreen={setStudioFullscreen}
      sidebar={sidebar}
      mapPane={mapPane}
    />
  )
}
