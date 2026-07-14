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

export type Subcategory = {
  id: string;
  category_id: string;
  name: string;
  slug?: string;
  sort_order?: number;
};

export type Category = {
  id: string;
  name: string;
  slug?: string;
  sort_order?: number;
  subcategories: Subcategory[];
};

export type FeatureProps = {
  id?: string;
  type?: string;
  class?: string;
  level?: number;
  title?: string;
  title_i18n?: { en?: string; ar?: string };
  floor_id?: string;
  store_id?: string;
  store_name?: string;
  facility_id?: string;
  facility_name?: string;
  facility_icon_url?: string;
  subcategory_id?: string;
  category_id?: string;
  subcategory_name?: string;
  category_name?: string;
  usecase?: string;
  visibility?: string;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

export type IndoorFeature = GeoJSON.Feature<GeoJSON.Geometry, FeatureProps>;

export type PanelMode =
  | "none"
  | "search"
  | "poi"
  | "more"
  | "directions";
