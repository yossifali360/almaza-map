import type { Amenity, IndoorFeature } from "./types";

const SHOP_CATEGORIES = [
  "Fashion - Accessories / Handbags / Shoes",
  "Fashion - Children & Maternity",
  "Fashion - Ladies",
  "Fashion - Men",
  "Fashion - Unisex",
  "Books / Stationery / Toys / Games / Gifts",
  "Electronics / Home Appliances / Mobile Phones",
  "Household / Furniture / Carpets",
  "Hypermarket",
  "Jewellery & Watches",
  "Luggage / Leather Goods",
  "Optics & Sunglasses",
  "Pharmacies / Health & Beauty / Fitness / Cosmetics / Perfumes",
  "Banks & Financial Services",
  "Services",
  "Sportswear & Goods",
  "Tailors & Textiles",
];

const DINE_CATEGORIES = [
  "Restaurants",
  "Cafes",
  "Fast Food",
  "Chocolates / Confectionery / Ice Cream",
];

const ENTERTAINMENT_CATEGORIES = [
  "Entertainment",
  "Magic Planet",
  "Vox Cinema",
  "iFLY",
  "Snow/Ski",
  "Little Explorers",
];

const FACILITIES_CATEGORIES = [
  "ATM",
  "Entrance",
  "Male Toilet",
  "Female Toilet",
  "Male Prayer Room",
  "Female Prayer Room",
  "Customer Service Desk",
  "First Aid Room",
  "Wheelchairs",
  "Electric Car Charging Station",
  "Lost and Found",
  "Gift Card",
  "Taxi",
  "Bus",
  "Careem Pick-up",
];

export const CATEGORY_TABS = [
  { id: "shop", label: "Shop", amenities: SHOP_CATEGORIES },
  { id: "dine", label: "Dine", amenities: DINE_CATEGORIES },
  { id: "entertainment", label: "Entertainment", amenities: ENTERTAINMENT_CATEGORIES },
  { id: "facilities", label: "Facilities", amenities: FACILITIES_CATEGORIES },
] as const;

export type CategoryTabId = (typeof CATEGORY_TABS)[number]["id"];

export function featureTitle(f: IndoorFeature): string {
  const p = f.properties || {};
  return (
    p.title_i18n?.en ||
    p.title ||
    (typeof p.store_name === "string" ? p.store_name : "") ||
    (typeof p.group_name === "string" ? p.group_name : "") ||
    (typeof p.title_i18n?.ar === "string" ? p.title_i18n.ar : "") ||
    (typeof p.type === "string" ? p.type : "") ||
    (p.id != null ? String(p.id) : "") ||
    ""
  );
}

export function searchableFeatures(
  features: IndoorFeature[],
  amenities: Amenity[]
): IndoorFeature[] {
  const amenityMap = new Map(amenities.map((a) => [a.id, a.title]));
  return features.filter((f) => {
    const title = featureTitle(f);
    if (!title) return false;
    const type = f.properties?.type;
    if (type === "poi" || type === "landmark") return true;
    if (type === "elevator" || type === "escalator" || type === "stairs") return false;
    if (type === "path-network" || type === "floor" || type === "walkable" || type === "gate") return false;
    const amenityTitle = f.properties?.amenity
      ? amenityMap.get(f.properties.amenity)
      : undefined;
    if (amenityTitle?.includes("Parking Bays")) return false;
    if (amenityTitle === "Other - Hidden" || amenityTitle === "Vacant") return false;
    return Boolean(title);
  });
}

export function filterByQuery(
  features: IndoorFeature[],
  query: string,
  amenities: Amenity[]
): IndoorFeature[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const amenityMap = new Map(amenities.map((a) => [a.id, a.title]));
  return searchableFeatures(features, amenities)
    .filter((f) => {
      const title = featureTitle(f).toLowerCase();
      const am = f.properties?.amenity
        ? amenityMap.get(f.properties.amenity)?.toLowerCase() || ""
        : "";
      return title.includes(q) || am.includes(q);
    })
    .slice(0, 60);
}

export function filterByAmenityTitle(
  features: IndoorFeature[],
  amenityTitle: string,
  amenities: Amenity[]
): IndoorFeature[] {
  const ids = new Set(
    amenities.filter((a) => a.title === amenityTitle).map((a) => a.id)
  );
  return searchableFeatures(features, amenities)
    .filter((f) => f.properties?.amenity && ids.has(f.properties.amenity))
    .sort((a, b) => featureTitle(a).localeCompare(featureTitle(b)));
}

export function amenityTitleFor(
  feature: IndoorFeature,
  amenities: Amenity[]
): string {
  const id = feature.properties?.amenity;
  if (!id) return feature.properties?.type || "";
  return amenities.find((a) => a.id === id)?.title || "";
}

export function findParkingByBay(
  features: IndoorFeature[],
  bayQuery: string
): IndoorFeature | undefined {
  const q = bayQuery.trim();
  if (!q) return undefined;
  return features.find((f) => {
    const bays = String(f.properties?.metadata?.bays || "");
    if (!bays) return false;
    return bays
      .split(/[,\s]+/)
      .map((b) => b.trim())
      .filter(Boolean)
      .includes(q);
  });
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
