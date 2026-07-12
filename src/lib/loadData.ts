import type { StyleSpecification } from "maplibre-gl";
import type { Amenity, Floor, IndoorFeature, Place } from "./types";

export type AppData = {
  place: Place;
  floors: Floor[];
  amenities: Amenity[];
  features: GeoJSON.FeatureCollection<
    GeoJSON.Geometry,
    IndoorFeature["properties"]
  >;
  style: StyleSpecification;
};

const API = "/api/v1";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function loadAppData(): Promise<AppData> {
  const [places, floors, amenities, features, style] = await Promise.all([
    fetchJson<Place[]>(`${API}/places`),
    fetchJson<Floor[]>(`${API}/floors`),
    fetchJson<Amenity[]>(`${API}/amenities`),
    fetchJson<GeoJSON.FeatureCollection>(`${API}/features`),
    // Style stays static (MapLibre layer recipe); spatial data comes from API.
    fetchJson<StyleSpecification>("/data/style.json"),
  ]);

  const place = places[0];
  if (!place) throw new Error("No place found");

  return {
    place,
    floors: [...floors].sort((a, b) => b.level - a.level),
    amenities,
    features: features as AppData["features"],
    style,
  };
}

export function amenityFileName(amenityId: string): string {
  return `${API}/amenities/${encodeURIComponent(amenityId)}/icon`;
}
