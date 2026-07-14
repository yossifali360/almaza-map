import { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { CHANGER_ICONS } from './changerIcons'
import {
  featureCentroid,
  featureRing,
  fitLogoToUnit,
  LOGO_SRC_SIZE,
  parseLogoCorners,
  quadToMatrix3d,
  resolveLogoUrl,
  type LogoCorners,
  type LogoDraft,
  type LogoStoreLookup,
} from './logos'

const FACILITY_MARKER_DIAMETER_M = 6.5
const FACILITY_MARKER_MIN_PX = 18
const FACILITY_MARKER_MAX_PX = 56

function markerSizePx(map: MapLibreMap, lng: number, lat: number): number {
  const halfM = FACILITY_MARKER_DIAMETER_M / 2
  const dLng = halfM / (111_320 * Math.cos((lat * Math.PI) / 180))
  const a = map.project({ lng, lat })
  const b = map.project({ lng: lng + dLng, lat })
  const px = Math.abs(b.x - a.x) * 2
  return Math.max(FACILITY_MARKER_MIN_PX, Math.min(FACILITY_MARKER_MAX_PX, px))
}

type LogoItem = {
  id: string
  url: string
  kind: 'logo' | 'facility' | 'changer'
  corners?: LogoCorners
  lng?: number
  lat?: number
}

function changerType(f: GeoJSON.Feature): keyof typeof CHANGER_ICONS | null {
  const t = String(f.properties?.type || '')
  if (t === 'elevator' || t === 'escalator' || t === 'stairs') return t
  return null
}

function isFacilityFeature(f: GeoJSON.Feature): boolean {
  const p = f.properties || {}
  return (
    String(p.type || '') === 'facilities' ||
    Boolean(p.facility_id) ||
    Boolean(p.facility_icon_url)
  )
}

function buildItems(
  features: GeoJSON.Feature[],
  logoByStoreId: LogoStoreLookup,
  logoByFacilityId: LogoStoreLookup,
  draft: LogoDraft | null,
): LogoItem[] {
  const out: LogoItem[] = []
  const seen = new Set<string>()

  for (const f of features) {
    const id = String(f.id ?? f.properties?.id ?? '')
    if (!id || seen.has(id)) continue

    if (draft?.featureId === id) continue

    const changer = changerType(f)
    if (changer) {
      const center =
        featureCentroid(f) ||
        (Number.isFinite(Number(f.properties?.x)) && Number.isFinite(Number(f.properties?.y))
          ? ([Number(f.properties?.x), Number(f.properties?.y)] as [number, number])
          : null)
      if (!center) continue
      seen.add(id)
      out.push({
        id,
        url: CHANGER_ICONS[changer],
        kind: 'changer',
        lng: center[0],
        lat: center[1],
      })
      continue
    }

    const storeId = String(f.properties?.store_id ?? '')
    const facilityId = String(f.properties?.facility_id ?? '')
    const fromStore = storeId ? logoByStoreId[storeId] : undefined
    const fromFacility = facilityId ? logoByFacilityId[facilityId] : undefined
    const url = resolveLogoUrl(
      (f.properties?.logo_url as string | undefined) ||
        (f.properties?.facility_icon_url as string | undefined) ||
        fromStore ||
        fromFacility ||
        null,
    )
    if (!url) continue

    if (isFacilityFeature(f) && !storeId) {
      const center =
        featureCentroid(f) ||
        (Number.isFinite(Number(f.properties?.x)) && Number.isFinite(Number(f.properties?.y))
          ? ([Number(f.properties?.x), Number(f.properties?.y)] as [number, number])
          : null)
      if (!center) continue
      seen.add(id)
      out.push({ id, url, kind: 'facility', lng: center[0], lat: center[1] })
      continue
    }

    let corners: LogoCorners | null = parseLogoCorners(
      f.properties as Record<string, unknown>,
      f,
    )
    if (!corners) corners = fitLogoToUnit(featureRing(f))
    if (!corners) continue

    seen.add(id)
    out.push({ id, url, kind: 'logo', corners })
  }

  return out
}

type Props = {
  map: MapLibreMap | null
  features: GeoJSON.Feature[]
  logoByStoreId: LogoStoreLookup
  logoByFacilityId?: LogoStoreLookup
  draft: LogoDraft | null
}

/**
 * HTML logos + circular facility / level-changer badges.
 */
export function StudioLogosOverlay({
  map,
  features,
  logoByStoreId,
  logoByFacilityId = {},
  draft,
}: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const nodesRef = useRef<Map<string, HTMLElement>>(new Map())
  const itemsRef = useRef<LogoItem[]>([])

  useEffect(() => {
    if (!map) return
    const parent = map.getContainer()
    const el = document.createElement('div')
    el.className = 'studio-logos-overlay'
    el.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;overflow:hidden;'
    parent.appendChild(el)
    hostRef.current = el
    return () => {
      el.remove()
      hostRef.current = null
      nodesRef.current.clear()
    }
  }, [map])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const items = buildItems(features, logoByStoreId, logoByFacilityId, draft)
    itemsRef.current = items

    const keep = new Set(items.map((i) => i.id))
    for (const [id, node] of [...nodesRef.current]) {
      if (!keep.has(id)) {
        node.remove()
        nodesRef.current.delete(id)
      }
    }

    for (const item of items) {
      let node = nodesRef.current.get(item.id)
      if (!node || node.dataset.kind !== item.kind) {
        node?.remove()
        if (item.kind === 'facility' || item.kind === 'changer') {
          const wrap = document.createElement('div')
          wrap.className =
            item.kind === 'changer'
              ? 'facility-map-marker facility-map-marker--changer absolute left-0 top-0'
              : 'facility-map-marker absolute left-0 top-0'
          wrap.dataset.kind = item.kind
          const img = document.createElement('img')
          img.alt = ''
          img.draggable = false
          wrap.appendChild(img)
          host.appendChild(wrap)
          node = wrap
        } else {
          const img = document.createElement('img')
          img.alt = ''
          img.draggable = false
          img.className = 'absolute left-0 top-0 object-fill'
          img.dataset.kind = 'logo'
          img.style.width = `${LOGO_SRC_SIZE}px`
          img.style.height = `${LOGO_SRC_SIZE}px`
          img.style.transformOrigin = '0 0'
          img.style.willChange = 'transform'
          host.appendChild(img)
          node = img
        }
        nodesRef.current.set(item.id, node)
      } else if (item.kind === 'changer' || item.kind === 'facility') {
        node.className =
          item.kind === 'changer'
            ? 'facility-map-marker facility-map-marker--changer absolute left-0 top-0'
            : 'facility-map-marker absolute left-0 top-0'
      }
      const img =
        item.kind === 'logo' ? (node as HTMLImageElement) : node.querySelector('img')
      if (img && img.src !== item.url) img.src = item.url
    }
  }, [features, logoByStoreId, logoByFacilityId, draft, map])

  useEffect(() => {
    if (!map) return
    const paint = () => {
      for (const item of itemsRef.current) {
        const node = nodesRef.current.get(item.id)
        if (!node) continue
        if (
          (item.kind === 'facility' || item.kind === 'changer') &&
          item.lng != null &&
          item.lat != null
        ) {
          const size = markerSizePx(map, item.lng, item.lat)
          const p = map.project({ lng: item.lng, lat: item.lat })
          node.style.width = `${size}px`
          node.style.height = `${size}px`
          node.style.transform = `translate(${p.x - size / 2}px, ${p.y - size / 2}px)`
          continue
        }
        if (!item.corners) continue
        const pts = item.corners.map(([lng, lat]) => {
          const p = map.project({ lng, lat })
          return { x: p.x, y: p.y }
        })
        node.style.transform = quadToMatrix3d(pts[0], pts[1], pts[2], pts[3])
      }
    }
    paint()
    map.on('render', paint)
    return () => {
      map.off('render', paint)
    }
  }, [map, features, logoByStoreId, logoByFacilityId, draft])

  return null
}
