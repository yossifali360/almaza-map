import type { Floor, IndoorFeature } from "../lib/types";
import { featureTitle } from "../lib/filterFeatures";
import { findFloorByLevel } from "../lib/floors";

type Props = {
  feature: IndoorFeature;
  floors: Floor[];
  onClose: () => void;
  onStartFromHere: () => void;
  onGoHere: () => void;
};

export function PoiDetailPanel({
  feature,
  floors,
  onClose,
  onStartFromHere,
  onGoHere,
}: Props) {
  const title = featureTitle(feature) || "Selected place";
  const category =
    (typeof feature.properties?.category_name === "string" &&
      feature.properties.category_name) ||
    (typeof feature.properties?.type === "string"
      ? feature.properties.type
      : "");
  const sub =
    typeof feature.properties?.subcategory_name === "string"
      ? feature.properties.subcategory_name
      : "";
  const floor = findFloorByLevel(floors, Number(feature.properties?.level ?? 0));

  return (
    <div className="drawer poi-drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <div>
          <h3>{title}</h3>
          <p className="muted">
            {[category, sub, floor?.name].filter(Boolean).join(" · ")}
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
