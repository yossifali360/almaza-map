export type Place = {
  id: string;
  name: string;
  address?: string;
  location: { lat: number; lng: number };
  metadata?: Record<string, unknown>;
};

export type Floor = {
  id: string;
  place_id: string;
  level: number;
  name: string;
  anchors?: { lat: number; lng: number }[];
  metadata?: { title_ar?: string } | null;
};

export type Amenity = {
  id: string;
  title: string;
};

export type FeatureProps = {
  id?: string;
  type?: string;
  class?: string;
  level?: number;
  title?: string;
  title_i18n?: { en?: string; ar?: string };
  amenity?: string;
  floor_id?: string;
  usecase?: string;
  visibility?: string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

export type IndoorFeature = GeoJSON.Feature<GeoJSON.Geometry, FeatureProps>;

export type PanelMode =
  | "none"
  | "categories"
  | "search"
  | "poi"
  | "findcar"
  | "more"
  | "directions";
