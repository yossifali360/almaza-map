import type { IndoorFeature } from "./types";

export function featureTitle(f: IndoorFeature): string {
  const p = f.properties || {};
  return (
    p.title_i18n?.en ||
    p.title ||
    (typeof p.store_name === "string" ? p.store_name : "") ||
    (typeof p.facility_name === "string" ? p.facility_name : "") ||
    (typeof p.group_name === "string" ? p.group_name : "") ||
    (typeof p.title_i18n?.ar === "string" ? p.title_i18n.ar : "") ||
    (typeof p.type === "string" ? p.type : "") ||
    (p.id != null ? String(p.id) : "") ||
    ""
  );
}

export function searchableFeatures(features: IndoorFeature[]): IndoorFeature[] {
  return features.filter((f) => {
    const title = featureTitle(f);
    if (!title) return false;
    const type = f.properties?.type;
    if (type === "poi" || type === "landmark") return true;
    if (type === "elevator" || type === "escalator" || type === "stairs") return false;
    if (type === "dead-zone") return false;
    if (
      type === "path-network" ||
      type === "floor" ||
      type === "gate"
    ) {
      return false;
    }
    return Boolean(title);
  });
}

export function filterByQuery(
  features: IndoorFeature[],
  query: string
): IndoorFeature[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return searchableFeatures(features)
    .filter((f) => {
      const title = featureTitle(f).toLowerCase();
      const sub = String(f.properties?.subcategory_name || "").toLowerCase();
      const cat = String(f.properties?.category_name || "").toLowerCase();
      const fac = String(f.properties?.facility_name || "").toLowerCase();
      return title.includes(q) || sub.includes(q) || cat.includes(q) || fac.includes(q);
    })
    .slice(0, 60);
}

export function shopsForSubcategory(
  features: IndoorFeature[],
  subcategoryId: string
): IndoorFeature[] {
  return searchableFeatures(features)
    .filter((f) => f.properties?.subcategory_id === subcategoryId)
    .sort((a, b) => featureTitle(a).localeCompare(featureTitle(b)));
}

export function uncategorizedShops(
  features: IndoorFeature[],
  categories: { subcategories: { id: string }[] }[]
): IndoorFeature[] {
  const known = new Set(
    categories.flatMap((c) => c.subcategories.map((s) => s.id))
  );
  return searchableFeatures(features)
    .filter((f) => {
      const type = f.properties?.type;
      if (type && type !== "shop" && type !== "dining" && type !== "dining-booth") {
        return false;
      }
      const subId = f.properties?.subcategory_id;
      return !subId || !known.has(String(subId));
    })
    .sort((a, b) => featureTitle(a).localeCompare(featureTitle(b)));
}

/** Placed facility units (toilets, ATM, …) for the side menu. */
export function facilityFeatures(features: IndoorFeature[]): IndoorFeature[] {
  return searchableFeatures(features)
    .filter((f) => {
      const p = f.properties || {};
      const type = String(p.type || "");
      return (
        type === "facilities" ||
        Boolean(p.facility_id) ||
        Boolean(p.facility_icon_url) ||
        Boolean(p.facility_name)
      );
    })
    .sort((a, b) => featureTitle(a).localeCompare(featureTitle(b)));
}

export function getFeatureCenter(
  feature: IndoorFeature
): [number, number] | null {
  const g = feature.geometry;
  if (!g) return null;
  if (g.type === "Point") return g.coordinates as [number, number];
  if (g.type === "LineString") {
    const mid = g.coordinates[Math.floor(g.coordinates.length / 2)];
    return mid as [number, number];
  }
  if (g.type === "Polygon") {
    const ring = g.coordinates[0];
    let x = 0,
      y = 0,
      n = 0;
    for (const c of ring) {
      x += c[0];
      y += c[1];
      n++;
    }
    return n ? [x / n, y / n] : null;
  }
  if (g.type === "MultiPolygon") {
    const ring = g.coordinates[0]?.[0];
    if (!ring) return null;
    let x = 0,
      y = 0,
      n = 0;
    for (const c of ring) {
      x += c[0];
      y += c[1];
      n++;
    }
    return n ? [x / n, y / n] : null;
  }
  return null;
}
