import { featureTitle } from "../lib/filterFeatures";
import type { IndoorFeature } from "../lib/types";
import type { LevelChangerKind } from "../lib/routing";
import type { WalkStatus } from "../lib/walkAnimation";

type Props = {
  from: IndoorFeature | null;
  to: IndoorFeature | null;
  activeSlot: "from" | "to";
  routingBusy: boolean;
  routeHint: string | null;
  hasRoute: boolean;
  walkStatus: WalkStatus;
  walkProgress: number;
  availableChangers: LevelChangerKind[];
  preferredChanger: LevelChangerKind | null;
  onPreferredChanger: (kind: LevelChangerKind) => void;
  onSelectSlot: (slot: "from" | "to") => void;
  onClearSlot: (slot: "from" | "to") => void;
  onSwap: () => void;
  onShowRoute: () => void;
  onPlayWalk: () => void;
  onPauseWalk: () => void;
  onStopWalk: () => void;
  onClose: () => void;
};

function slotLabel(f: IndoorFeature | null, empty: string): string {
  if (!f) return empty;
  const title = featureTitle(f);
  const level = f.properties?.level;
  const label = title || "Selected place";
  return `${label}${level != null && Number.isFinite(Number(level)) ? ` (L${level})` : ""}`;
}

const CHANGER_LABELS: Record<LevelChangerKind, string> = {
  elevator: "Elevator",
  escalator: "Escalator",
  stairs: "Stairs",
};

export function DirectionsPanel({
  from,
  to,
  activeSlot,
  routingBusy,
  routeHint,
  hasRoute,
  walkStatus,
  walkProgress,
  availableChangers,
  preferredChanger,
  onPreferredChanger,
  onSelectSlot,
  onClearSlot,
  onSwap,
  onShowRoute,
  onPlayWalk,
  onPauseWalk,
  onStopWalk,
  onClose,
}: Props) {
  const canRoute = Boolean(from && to);
  const playing = walkStatus === "playing";
  const crossFloor =
    from != null &&
    to != null &&
    Math.abs(Number(from.properties?.level ?? 0) - Number(to.properties?.level ?? 0)) >
      0.01;
  const showChangerPicker = crossFloor && availableChangers.length > 0;

  return (
    <div className="drawer directions-drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <h3>Directions</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="directions-body">
        <p className="muted pad-tight">
          Choose start and destination on the map, or by search / categories.
        </p>

        <div className="route-slots">
          <button
            type="button"
            className={
              activeSlot === "from" ? "route-slot active" : "route-slot"
            }
            onClick={() => onSelectSlot("from")}
          >
            <span className="slot-dot from" />
            <span className="slot-text">
              <small>From</small>
              <strong>{slotLabel(from, "Tap map to set start")}</strong>
            </span>
            {from ? (
              <span
                className="slot-clear"
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onClearSlot("from");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    onClearSlot("from");
                  }
                }}
              >
                ×
              </span>
            ) : null}
          </button>

          <button type="button" className="swap-btn" onClick={onSwap} aria-label="Swap">
            ↕
          </button>

          <button
            type="button"
            className={activeSlot === "to" ? "route-slot active" : "route-slot"}
            onClick={() => onSelectSlot("to")}
          >
            <span className="slot-dot to" />
            <span className="slot-text">
              <small>To</small>
              <strong>{slotLabel(to, "Tap map to set destination")}</strong>
            </span>
            {to ? (
              <span
                className="slot-clear"
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onClearSlot("to");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.stopPropagation();
                    onClearSlot("to");
                  }
                }}
              >
                ×
              </span>
            ) : null}
          </button>
        </div>

        {showChangerPicker ? (
          <div className="changer-picker">
            <p className="changer-picker-label">Go via</p>
            <div className="changer-picker-options" role="group" aria-label="Floor change method">
              {availableChangers.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className={
                    preferredChanger === kind
                      ? "changer-option active"
                      : "changer-option"
                  }
                  onClick={() => onPreferredChanger(kind)}
                >
                  {CHANGER_LABELS[kind]}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <button
          type="button"
          className="primary-btn"
          disabled={!canRoute || routingBusy}
          onClick={onShowRoute}
        >
          {routingBusy ? "Finding route…" : "Show route"}
        </button>

        {!canRoute ? (
          <p className="muted route-hint">
            Set both From and To, then tap Show route.
          </p>
        ) : null}

        {hasRoute ? (
          <div className="walk-controls">
            <div className="walk-progress">
              <div
                className="walk-progress-bar"
                style={{ width: `${Math.round(walkProgress * 100)}%` }}
              />
            </div>
            <div className="walk-buttons">
              {playing ? (
                <button type="button" className="secondary-btn" onClick={onPauseWalk}>
                  Pause
                </button>
              ) : (
                <button type="button" className="secondary-btn" onClick={onPlayWalk}>
                  {walkStatus === "done" ? "Replay walk" : "Play walkthrough"}
                </button>
              )}
              <button
                type="button"
                className="ghost-btn"
                onClick={onStopWalk}
                disabled={walkStatus === "idle"}
              >
                Stop
              </button>
            </div>
          </div>
        ) : null}

        {routeHint ? <p className="muted route-hint">{routeHint}</p> : null}
      </div>
    </div>
  );
}
