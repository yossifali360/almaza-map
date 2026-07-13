/// <reference types="vite/client" />

import type maplibregl from "maplibre-gl";

interface ImportMetaEnv {
  readonly VITE_MAP_SHOW_FEATURES?: string;
  readonly VITE_MAP_SHOW_CORRIDORS?: string;
  readonly VITE_MAP_SHOW_GATES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  interface Window {
    maplibregl: typeof maplibregl;
    __almazaMap?: import("maplibre-gl").Map;
  }
}

export {};
