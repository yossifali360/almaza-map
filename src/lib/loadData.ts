import type { Category, Floor, IndoorFeature, Place } from "./types";

export type AppData = {
  place: Place;
  floors: Floor[];
  categories: Category[];
  features: GeoJSON.FeatureCollection<
    GeoJSON.Geometry,
    IndoorFeature["properties"]
  >;
};

const API = "/api/v1";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function loadAppData(): Promise<AppData> {
  const [places, floors, categories, features] = await Promise.all([
    fetchJson<Place[]>(`${API}/places`),
    fetchJson<Floor[]>(`${API}/floors`),
    fetchJson<Category[]>(`${API}/categories`),
    fetchJson<GeoJSON.FeatureCollection>(`${API}/features`),
  ]);

  const place = places[0];
  if (!place) throw new Error("No place found");

  return {
    place,
    floors: [...floors].sort((a, b) => b.level - a.level),
    categories,
    features: features as AppData["features"],
  };
}
