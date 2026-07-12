import type { Amenity, IndoorFeature } from "../lib/types";
import { amenityTitleFor, featureTitle } from "../lib/filterFeatures";

type Props = {
  query: string;
  results: IndoorFeature[];
  amenities: Amenity[];
  onSelect: (f: IndoorFeature) => void;
  onClose: () => void;
};

export function SearchResults({
  query,
  results,
  amenities,
  onSelect,
  onClose,
}: Props) {
  return (
    <div className="drawer search-drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <h3>Results{query ? ` for “${query}”` : ""}</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      {results.length === 0 ? (
        <p className="muted pad">No places found.</p>
      ) : (
        <ul className="result-list">
          {results.map((f) => (
            <li key={String(f.properties?.id)}>
              <button type="button" onClick={() => onSelect(f)}>
                <strong>{featureTitle(f)}</strong>
                <span>
                  {amenityTitleFor(f, amenities)} · L
                  {String(f.properties?.level)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
