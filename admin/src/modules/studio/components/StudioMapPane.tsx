import { Map as MapLibreMap } from 'maplibre-gl'
import type { RefObject } from 'react'
import { LogoEditControls, type LogoCorners, type LogoDraft, type LogoStoreLookup } from '../logos'
import { StudioLogosOverlay } from '../StudioLogosOverlay'
import { MapTraceOverlay } from '../TraceOverlay'

export type StudioMapPaneProps = {
  mapRef: RefObject<HTMLDivElement | null>
  mapInstance: MapLibreMap | null
  studioFullscreen: boolean
  overlayFile: File | null
  overlayOpacity: number
  adjustOverlay: boolean
  overlayFitKey: number
  logoFeatures: GeoJSON.Feature[]
  logoByStoreId: LogoStoreLookup
  logoByFacilityId: LogoStoreLookup
  logoEditing: boolean
  logoDraft: LogoDraft | null
  onLogoCornersChange: (corners: LogoCorners) => void
  floatTip?: { text: string; x: number; y: number } | null
}

export function StudioMapPane({
  mapRef,
  mapInstance,
  studioFullscreen,
  overlayFile,
  overlayOpacity,
  adjustOverlay,
  overlayFitKey,
  logoFeatures,
  logoByStoreId,
  logoByFacilityId,
  logoEditing,
  logoDraft,
  onLogoCornersChange,
  floatTip = null,
}: StudioMapPaneProps) {
  return (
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
}
