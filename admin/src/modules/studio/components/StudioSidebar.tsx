import type { StudioContext } from '../api'
import { featureIdOf, isGateHostFeature } from '../geometry'
import { isLevelChangerType, isCorridorFeature, STUDIO_TOOLS, type Tool } from '../types'

export type StudioSidebarProps = {
  studioFullscreen: boolean
  onExitFullscreen: () => void
  ctx: StudioContext | undefined
  floorId: string
  onFloorChange: (floorId: string) => void
  selectedType: string
  onSelectedTypeChange: (type: string) => void
  storeId: string
  onStoreIdChange: (storeId: string) => void
  facilityId: string
  onFacilityIdChange: (facilityId: string) => void
  title: string
  onTitleChange: (title: string) => void
  features: GeoJSON.Feature[]
  selectedFeature: GeoJSON.Feature | null | undefined
  selectedServerId: string | null
  corridorCount: number
  pairCode: string
  onPairCodeChange: (pairCode: string) => void
  selectedLogoUrl: string | null
  logoEditing: boolean
  tool: Tool
  onToolChange: (tool: Tool) => void
  help: string
  canUndo: boolean
  canRedo: boolean
  overlayFile: File | null
  overlayOpacity: number
  adjustOverlay: boolean
  onDeleteGate: (gateId: string) => void | Promise<void>
  onSelectGate: (gateId: string) => void
  onAddGateOnEdge: (hostId: string) => void
  onUpdateSelected: () => void | Promise<void>
  onDeleteSelected: () => void | Promise<void>
  onStartLogoEdit: () => void
  onSaveLogoPlacement: () => void | Promise<void>
  onFitLogoNow: () => void
  onCancelLogoEdit: () => void
  onUndo: () => void | Promise<void>
  onRedo: () => void | Promise<void>
  onSaveDrawing: () => void | Promise<void>
  onClearDraft: () => void
  onOverlayFileChange: (file: File | null) => void
  onOverlayOpacityChange: (opacity: number) => void
  onAdjustOverlayToggle: () => void
  onOverlayFitToView: () => void
  onRemoveOverlay: () => void
}

function GatePanel({
  features,
  selectedFeature,
  selectedServerId,
  onSelectGate,
  onDeleteGate,
  onAddGateOnEdge,
}: Pick<
  StudioSidebarProps,
  | 'features'
  | 'selectedFeature'
  | 'selectedServerId'
  | 'onSelectGate'
  | 'onDeleteGate'
  | 'onAddGateOnEdge'
>) {
  const host =
    selectedFeature && isGateHostFeature(selectedFeature)
      ? selectedFeature
      : selectedFeature && String(selectedFeature.properties?.type) === 'gate'
        ? features.find(
            (f) =>
              featureIdOf(f) === String(selectedFeature.properties?.host_feature_id || ''),
          )
        : null

  if (!host) return null

  const hostId = featureIdOf(host)
  const gates = features.filter(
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
                  onClick={() => onSelectGate(gid)}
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
        onClick={() => onAddGateOnEdge(hostId)}
      >
        Add gate on edge
      </button>
    </div>
  )
}

export function StudioSidebar({
  studioFullscreen,
  onExitFullscreen,
  ctx,
  floorId,
  onFloorChange,
  selectedType,
  onSelectedTypeChange,
  storeId,
  onStoreIdChange,
  facilityId,
  onFacilityIdChange,
  title,
  onTitleChange,
  features,
  selectedFeature,
  selectedServerId,
  corridorCount,
  pairCode,
  onPairCodeChange,
  selectedLogoUrl,
  logoEditing,
  tool,
  onToolChange,
  help,
  canUndo,
  canRedo,
  overlayFile,
  overlayOpacity,
  adjustOverlay,
  onDeleteGate,
  onSelectGate,
  onAddGateOnEdge,
  onUpdateSelected,
  onDeleteSelected,
  onStartLogoEdit,
  onSaveLogoPlacement,
  onFitLogoNow,
  onCancelLogoEdit,
  onUndo,
  onRedo,
  onSaveDrawing,
  onClearDraft,
  onOverlayFileChange,
  onOverlayOpacityChange,
  onAdjustOverlayToggle,
  onOverlayFitToView,
  onRemoveOverlay,
}: StudioSidebarProps) {
  const selectedIsCorridor =
    selectedType === 'path-network' ||
    selectedType === 'routing' ||
    isCorridorFeature(selectedFeature)

  const selectedLevelChanger = isLevelChangerType(selectedType)
    ? selectedType.charAt(0).toUpperCase() + selectedType.slice(1)
    : null

  const isSelectedLevelChanger = Boolean(selectedLevelChanger)

  const pairCodeFloorCount = pairCode.trim()
    ? features.filter((f) => {
        const t = String(f.properties?.type || '')
        if (!isLevelChangerType(t)) return false
        return String(f.properties?.pair_code || '') === pairCode.trim()
      }).length
    : 0

  return (
    <div className={`card space-y-3 ${studioFullscreen ? 'h-full overflow-y-auto' : ''}`}>
      {studioFullscreen && (
        <div className="flex items-center justify-between gap-2 sticky top-0 z-10 bg-[var(--panel)] pb-2 border-b border-[var(--border)]">
          <div className="text-sm font-semibold">Map Studio</div>
          <button type="button" className="btn secondary" onClick={onExitFullscreen}>
            Exit full screen
          </button>
        </div>
      )}
      <div className="field">
        <label>Floor</label>
        <select
          value={floorId || ''}
          onChange={(e) => onFloorChange(e.target.value)}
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
            <strong>{ctx?.floors.find((f) => f.id === floorId)?.name || floorId}</strong>
          </p>
        )}
      </div>
      <div className="field">
        <label>Object type</label>
        <select
          value={selectedType}
          onChange={(e) => onSelectedTypeChange(e.target.value)}
        >
          <option value="shop">Shop unit</option>
          <option value="facilities">Facility</option>
          <option value="elevator">Elevator</option>
          <option value="escalator">Escalator</option>
          <option value="stairs">Stairs</option>
          <option value="poi">POI</option>
          <option value="dead-zone">Dead zone (not walkable)</option>
          <option value="path-network">Path / corridor</option>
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
          <select value={storeId} onChange={(e) => onStoreIdChange(e.target.value)}>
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
          <select value={facilityId} onChange={(e) => onFacilityIdChange(e.target.value)}>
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
        <input value={title} onChange={(e) => onTitleChange(e.target.value)} />
      </div>
      <GatePanel
        features={features}
        selectedFeature={selectedFeature}
        selectedServerId={selectedServerId}
        onSelectGate={onSelectGate}
        onDeleteGate={onDeleteGate}
        onAddGateOnEdge={onAddGateOnEdge}
      />
      {corridorCount === 0 && (
        <p className="muted text-sm m-0 rounded-lg border border-dashed border-[var(--border)] p-3">
          No walk corridors on this floor yet. Draw with <strong>Walk corridor</strong> or{' '}
          <strong>Walk curve</strong>.
        </p>
      )}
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
                onChange={(e) => onPairCodeChange(e.target.value)}
                placeholder="e.g. 1 or E1"
              />
              <p className="muted text-xs m-0">
                Same code on this {selectedLevelChanger?.toLowerCase()} and its partner on another
                floor (e.g. both use <strong>1</strong>). Then click <strong>Save properties</strong>.
              </p>
              {pairCode.trim() && (
                <p className="muted text-xs m-0">
                  On this floor with code “{pairCode.trim()}”: {pairCodeFloorCount} · look for the same
                  code on other floors after Save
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
                <button type="button" className="btn secondary" onClick={onStartLogoEdit}>
                  Edit logo
                </button>
              ) : (
                <div className="space-y-2">
                  <p className="muted text-xs m-0">
                    Same controls as Trace overlay: drag to move, corner handles to resize, top
                    handle to rotate. Size stays fixed on the map when you zoom.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn" onClick={() => void onSaveLogoPlacement()}>
                      Save logo
                    </button>
                    <button type="button" className="btn secondary" onClick={onFitLogoNow}>
                      Fit to unit
                    </button>
                    <button type="button" className="btn secondary" onClick={onCancelLogoEdit}>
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
        {STUDIO_TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn secondary ${tool === t.id ? 'outline outline-2 outline-[var(--accent)]' : ''}`}
            onClick={() => onToolChange(t.id)}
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
          onClick={() => void onUndo()}
        >
          Undo
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={!canRedo}
          title="Ctrl+Y"
          onClick={() => void onRedo()}
        >
          Redo
        </button>
        <button type="button" className="btn" onClick={() => void onSaveDrawing()}>
          Save drawing
        </button>
        <button type="button" className="btn secondary" onClick={onClearDraft}>
          Clear draft
        </button>
      </div>
      <div className="field">
        <label>Trace overlay (local only)</label>
        <input
          type="file"
          accept="image/*"
          onChange={(e) => onOverlayFileChange(e.target.files?.[0] ?? null)}
        />
      </div>
      <div className="field">
        <label>Opacity {overlayOpacity}%</label>
        <input
          type="range"
          min={5}
          max={100}
          value={overlayOpacity}
          onChange={(e) => onOverlayOpacityChange(Number(e.target.value))}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`btn secondary ${adjustOverlay ? 'outline outline-2 outline-[var(--accent)]' : ''}`}
          disabled={!overlayFile}
          onClick={onAdjustOverlayToggle}
        >
          Adjust overlay
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={!overlayFile}
          onClick={onOverlayFitToView}
        >
          Fit to view
        </button>
        <button
          type="button"
          className="btn secondary"
          disabled={!overlayFile}
          onClick={onRemoveOverlay}
        >
          Remove overlay
        </button>
      </div>
    </div>
  )
}
