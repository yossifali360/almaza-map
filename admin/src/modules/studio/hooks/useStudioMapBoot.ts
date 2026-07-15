import { useEffect, type MutableRefObject, type RefObject } from 'react'
import maplibregl, { Map as MapLibreMap } from 'maplibre-gl'
import {
  TerraDraw,
  TerraDrawPointMode,
  TerraDrawPolygonMode,
  TerraDrawLineStringMode,
  TerraDrawSelectMode,
  TerraDrawRenderMode,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import { installLogoStackKeeper, raiseLogoLayers } from '../logos'
import { buildStudioMapStyle, raiseExistingLayers } from '../mapStyle'
import { CLOSE_PX } from '../types'

type Place = { lng: number; lat: number }

export function useStudioMapBoot(opts: {
  mapRef: RefObject<HTMLDivElement | null>
  mapObj: MutableRefObject<MapLibreMap | null>
  drawRef: MutableRefObject<TerraDraw | null>
  spacePanRef: MutableRefObject<boolean>
  place: Place | undefined
  onReady: (map: MapLibreMap) => void
  onTeardown: () => void
}) {
  const { mapRef, mapObj, drawRef, spacePanRef, place, onReady, onTeardown } = opts

  useEffect(() => {
    if (!mapRef.current || mapObj.current) return
    const center = place || { lng: 31.365422, lat: 30.081438 }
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
        style: buildStudioMapStyle(),
        center: [center.lng, center.lat],
        zoom: 17,
        pitch: 40,
        bearing: -87,
      })

      mapObj.current = map
      onReady(map)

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
        map.dragPan.disable()
        uninstallLogoKeeper = installLogoStackKeeper(map)
        raiseExistingLayers(map)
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
      spacePanRef.current = false
      onTeardown()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.lng, place?.lat])
}
