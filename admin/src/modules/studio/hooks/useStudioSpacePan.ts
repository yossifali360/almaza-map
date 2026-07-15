import { useEffect, type MutableRefObject } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * Hold Space + drag to pan without leaving the current draw tool / in-progress shape.
 */
export function useStudioSpacePan(
  mapInstance: MapLibreMap | null,
  spacePanRef: MutableRefObject<boolean>,
) {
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
  }, [mapInstance, spacePanRef])
}
