import { useState } from "react";

type Props = {
  onSearch: (bay: string) => void;
  onClose: () => void;
  message?: string;
};

export function FindCarPanel({ onSearch, onClose, message }: Props) {
  const [bay, setBay] = useState("");

  return (
    <div className="drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <h3>Find my car</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="pad find-car">
        <p className="muted">Enter your parking bay number</p>
        <input
          value={bay}
          onChange={(e) => setBay(e.target.value)}
          placeholder="e.g. 9567"
          inputMode="numeric"
        />
        <button
          type="button"
          className="primary-btn"
          onClick={() => onSearch(bay.trim())}
          disabled={!bay.trim()}
        >
          Find bay
        </button>
        {message ? <p className="error-msg">{message}</p> : null}
      </div>
    </div>
  );
}
