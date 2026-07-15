import type { ReactNode } from 'react'

export type StudioPageChromeProps = {
  studioFullscreen: boolean
  setStudioFullscreen: (value: boolean) => void
  sidebar: ReactNode
  mapPane: ReactNode
}

export function StudioPageChrome({
  studioFullscreen,
  setStudioFullscreen,
  sidebar,
  mapPane,
}: StudioPageChromeProps) {
  return (
    <div
      className={
        studioFullscreen ? 'fixed inset-0 z-[100] flex flex-col bg-[var(--bg)] p-3' : ''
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
