import { useMemo, useState } from "react";
import type { Category, Floor, IndoorFeature } from "../lib/types";
import {
  featureTitle,
  facilityFeatures,
  filterByQuery,
  shopsForSubcategory,
  uncategorizedShops,
} from "../lib/filterFeatures";
import { findFloorByLevel } from "../lib/floors";

type Props = {
  categories: Category[];
  features: IndoorFeature[];
  floors: Floor[];
  query: string;
  onQueryChange: (q: string) => void;
  onSelectShop: (f: IndoorFeature) => void;
  onMore: () => void;
};

function CategoryIcon({ name }: { name: string }) {
  const key = name.trim().toLowerCase();
  if (key.includes("dine") || key.includes("food") || key.includes("restaurant")) {
    return (
      <span className="side-cat-icon dine" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path
            fill="currentColor"
            d="M8.1 3.5v7.2c0 1-.6 1.8-1.5 2.1V20h-1v-7.2C4.7 12.5 4 11.7 4 10.7V3.5h1.2v5.2h1V3.5H8.1zm9.3 0c2 1.8 2.6 4.1 2.6 6.4 0 2-.9 3.4-2.6 3.9V20h-1.2v-6.2c-1.7-.5-2.6-1.9-2.6-3.9 0-2.3.6-4.6 2.6-6.4h1.2z"
          />
        </svg>
      </span>
    );
  }
  if (key.includes("entertain")) {
    return (
      <span className="side-cat-icon entertain" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path
            fill="currentColor"
            d="M12 2a10 10 0 1 0 .001 20.001A10 10 0 0 0 12 2zm-4.2 8.3a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zm8.4 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zM12 17.2c-2.2 0-4-1.2-4.7-3h9.4c-.7 1.8-2.5 3-4.7 3z"
          />
        </svg>
      </span>
    );
  }
  if (key.includes("facilit")) {
    return (
      <span className="side-cat-icon facility" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path
            fill="currentColor"
            d="M8 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM5 8h2l1.2 4H6.5L5 8zm1.5 10.5L8 14H6l-1.5 4.5h2zM18 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm-1 4h2l-1.5 4.5H16L17 8zm-1.5 10.5L17 14h-2l1.5 4.5z"
          />
        </svg>
      </span>
    );
  }
  return (
    <span className="side-cat-icon shop" aria-hidden>
      <svg viewBox="0 0 24 24" width="22" height="22">
        <path
          fill="currentColor"
          d="M7 7V6a5 5 0 0 1 10 0v1h2.2c.6 0 1 .5.9 1.1l-1.5 10A1.5 1.5 0 0 1 17.1 20H6.9a1.5 1.5 0 0 1-1.5-1.9L3.9 8.1C3.8 7.5 4.2 7 4.8 7H7zm2 0h6V6a3 3 0 0 0-6 0v1z"
        />
      </svg>
    </span>
  );
}

export function SideMenu({
  categories,
  features,
  floors,
  query,
  onQueryChange,
  onSelectShop,
  onMore,
}: Props) {
  const [openCategoryId, setOpenCategoryId] = useState<string | null>(null);
  const [openSubId, setOpenSubId] = useState<string | null>(null);

  const searchHits = useMemo(() => {
    if (!query.trim()) return [];
    return filterByQuery(features, query);
  }, [features, query]);

  const otherShops = useMemo(
    () => uncategorizedShops(features, categories),
    [features, categories]
  );

  const facilities = useMemo(() => facilityFeatures(features), [features]);

  const floorLabel = (f: IndoorFeature) => {
    const floor = findFloorByLevel(floors, Number(f.properties?.level ?? 0));
    return floor?.name || `L${f.properties?.level ?? 0}`;
  };

  return (
    <aside className="side-menu" aria-label="Browse shops">
      <div className="side-search">
        <svg className="side-search-icon" viewBox="0 0 24 24" aria-hidden>
          <path
            fill="currentColor"
            d="M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"
          />
        </svg>
        <input
          type="search"
          placeholder="Search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          aria-label="Search shops"
        />
        {query ? (
          <button
            type="button"
            className="side-search-clear"
            onClick={() => onQueryChange("")}
            aria-label="Clear search"
          >
            ×
          </button>
        ) : null}
      </div>

      <div className="side-menu-body">
        {query.trim() ? (
          <ul className="side-shop-list">
            {searchHits.length === 0 ? (
              <li className="side-empty">No matches</li>
            ) : (
              searchHits.map((f) => (
                <li key={String(f.properties?.id)}>
                  <button type="button" onClick={() => onSelectShop(f)}>
                    <strong>{featureTitle(f)}</strong>
                    <span>
                      {String(f.properties?.subcategory_name || f.properties?.type || "")}
                      {" · "}
                      {floorLabel(f)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : (
          <ul className="side-cat-list">
            {categories.map((cat) => {
              const open = openCategoryId === cat.id;
              return (
                <li key={cat.id} className={open ? "open" : undefined}>
                  <button
                    type="button"
                    className="side-cat-row"
                    aria-expanded={open}
                    onClick={() => {
                      setOpenCategoryId(open ? null : cat.id);
                      setOpenSubId(null);
                    }}
                  >
                    <CategoryIcon name={cat.name} />
                    <span className="side-cat-label">{cat.name}</span>
                    <span className={`side-chevron${open ? " up" : ""}`} aria-hidden />
                  </button>
                  {open ? (
                    <ul className="side-sub-list">
                      {cat.subcategories.map((sub) => {
                        const subOpen = openSubId === sub.id;
                        const shops = shopsForSubcategory(features, sub.id);
                        return (
                          <li key={sub.id}>
                            <button
                              type="button"
                              className="side-sub-row"
                              aria-expanded={subOpen}
                              onClick={() =>
                                setOpenSubId(subOpen ? null : sub.id)
                              }
                            >
                              <span>{sub.name}</span>
                              <span
                                className={`side-chevron small${subOpen ? " up" : ""}`}
                                aria-hidden
                              />
                            </button>
                            {subOpen ? (
                              <ul className="side-shop-list">
                                {shops.length === 0 ? (
                                  <li className="side-empty">No shops yet</li>
                                ) : (
                                  shops.map((f) => (
                                    <li key={String(f.properties?.id)}>
                                      <button
                                        type="button"
                                        onClick={() => onSelectShop(f)}
                                      >
                                        <strong>{featureTitle(f)}</strong>
                                        <span>{floorLabel(f)}</span>
                                      </button>
                                    </li>
                                  ))
                                )}
                              </ul>
                            ) : null}
                          </li>
                        );
                      })}
                      {cat.name.toLowerCase() === "shop" && otherShops.length > 0 ? (
                        <li>
                          <button
                            type="button"
                            className="side-sub-row"
                            aria-expanded={openSubId === "__other__"}
                            onClick={() =>
                              setOpenSubId(
                                openSubId === "__other__" ? null : "__other__"
                              )
                            }
                          >
                            <span>Other</span>
                            <span
                              className={`side-chevron small${
                                openSubId === "__other__" ? " up" : ""
                              }`}
                              aria-hidden
                            />
                          </button>
                          {openSubId === "__other__" ? (
                            <ul className="side-shop-list">
                              {otherShops.map((f) => (
                                <li key={String(f.properties?.id)}>
                                  <button
                                    type="button"
                                    onClick={() => onSelectShop(f)}
                                  >
                                    <strong>{featureTitle(f)}</strong>
                                    <span>{floorLabel(f)}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </li>
                      ) : null}
                    </ul>
                  ) : null}
                </li>
              );
            })}
            {facilities.length > 0 ? (
              <li className={openCategoryId === "__facilities__" ? "open" : undefined}>
                <button
                  type="button"
                  className="side-cat-row"
                  aria-expanded={openCategoryId === "__facilities__"}
                  onClick={() => {
                    setOpenCategoryId(
                      openCategoryId === "__facilities__" ? null : "__facilities__"
                    );
                    setOpenSubId(null);
                  }}
                >
                  <CategoryIcon name="Facilities" />
                  <span className="side-cat-label">Facilities</span>
                  <span
                    className={`side-chevron${
                      openCategoryId === "__facilities__" ? " up" : ""
                    }`}
                    aria-hidden
                  />
                </button>
                {openCategoryId === "__facilities__" ? (
                  <ul className="side-shop-list">
                    {facilities.map((f) => (
                      <li key={String(f.properties?.id)}>
                        <button type="button" onClick={() => onSelectShop(f)}>
                          <strong>{featureTitle(f)}</strong>
                          <span>{floorLabel(f)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ) : null}
          </ul>
        )}
      </div>

      <div className="side-menu-footer">
        <button type="button" className="side-footer-btn" onClick={onMore}>
          More
        </button>
      </div>
    </aside>
  );
}
