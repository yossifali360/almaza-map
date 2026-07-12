import type { Amenity, Floor, IndoorFeature } from "../lib/types";
import { amenityTitleFor, featureTitle } from "../lib/filterFeatures";
import { findFloorByLevel } from "../lib/floors";

type Props = {
  feature: IndoorFeature;
  amenities: Amenity[];
  floors: Floor[];
  onClose: () => void;
  onStartFromHere: () => void;
  onGoHere: () => void;
};

export function PoiDetailPanel({
  feature,
  amenities: amenitiesList,
  floors,
  onClose,
  onStartFromHere,
  onGoHere,
}: Props) {
  const title = featureTitle(feature) || "Selected place";
  const category = amenityTitleFor(feature, amenitiesList);
  const floor = findFloorByLevel(floors, Number(feature.properties?.level ?? 0));

  return (
    <div className="drawer poi-drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <div>
          <h3>{title}</h3>
          <p className="muted">
            {category}
            {floor ? ` · ${floor.name}` : ""}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>
      <div className="poi-actions">
        <button type="button" className="primary-btn" onClick={onStartFromHere}>
          Start from here
        </button>
        <button type="button" className="secondary-btn" onClick={onGoHere}>
          Go here
        </button>
      </div>
    </div>
  );
}
