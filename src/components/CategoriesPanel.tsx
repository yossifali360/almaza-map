import { useMemo, useState } from "react";
import type { Amenity, IndoorFeature } from "../lib/types";
import {
  CATEGORY_TABS,
  type CategoryTabId,
  amenityTitleFor,
  featureTitle,
  filterByAmenityTitle,
} from "../lib/filterFeatures";

type Props = {
  features: IndoorFeature[];
  amenities: Amenity[];
  onSelect: (f: IndoorFeature) => void;
  onClose: () => void;
};

export function CategoriesPanel({
  features,
  amenities,
  onSelect,
  onClose,
}: Props) {
  const [tab, setTab] = useState<CategoryTabId>("shop");
  const [sub, setSub] = useState<string | null>(null);

  const tabDef = CATEGORY_TABS.find((t) => t.id === tab)!;
  const availableSubs = useMemo(() => {
    return tabDef.amenities.filter(
      (title) => filterByAmenityTitle(features, title, amenities).length > 0
    );
  }, [tabDef, features, amenities]);

  const results = useMemo(() => {
    if (!sub) return [];
    return filterByAmenityTitle(features, sub, amenities);
  }, [sub, features, amenities]);

  return (
    <div className="drawer">
      <div className="drawer-handle" />
      <div className="drawer-header">
        <h3>{sub || tabDef.label}</h3>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      {!sub ? (
        <>
          <div className="cat-tabs">
            {CATEGORY_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                className={tab === t.id ? "pill active" : "pill"}
                onClick={() => {
                  setTab(t.id);
                  setSub(null);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <ul className="cat-list">
            {availableSubs.map((title) => (
              <li key={title}>
                <button type="button" onClick={() => setSub(title)}>
                  {title}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <button type="button" className="back-link" onClick={() => setSub(null)}>
            ← Back
          </button>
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
        </>
      )}
    </div>
  );
}
