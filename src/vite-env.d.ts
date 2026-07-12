/// <reference types="vite/client" />

import type maplibregl from "maplibre-gl";

declare global {
  interface Window {
    maplibregl: typeof maplibregl;
    __almazaMap?: import("maplibre-gl").Map;
  }
}

export {};
