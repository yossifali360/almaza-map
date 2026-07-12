type Props = {
  onClose: () => void;
  onDirections: () => void;
  onResetNorth: () => void;
  onClearRoute: () => void;
};

export function MorePanel({
  onClose,
  onDirections,
  onResetNorth,
  onClearRoute,
}: Props) {
  return (
    <div className="drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <h3>More</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <ul className="cat-list">
        <li>
          <button type="button" onClick={onDirections}>
            Directions (pick start & destination)
          </button>
        </li>
        <li>
          <button type="button" onClick={onResetNorth}>
            Reset map north
          </button>
        </li>
        <li>
          <button type="button" onClick={onClearRoute}>
            Clear route
          </button>
        </li>
        <li>
          <button type="button" disabled>
            City Centre Almaza Map
          </button>
        </li>
      </ul>
    </div>
  );
}
