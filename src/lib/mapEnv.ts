/** Vite env flags for map layers (repo root `.env`). Restart `npm run dev` after changes. */

function envFlag(value: string | undefined, defaultOn: boolean): boolean {
  if (value === undefined || value === "") return defaultOn;
  return value !== "false" && value !== "0";
}

/** Vector geo data (shops, paths, POIs, parking bays, …). */
export function mapShowFeatures(): boolean {
  return envFlag(import.meta.env.VITE_MAP_SHOW_FEATURES, true);
}

/** Subtle walk-corridor centerlines (path-network) before routing. */
export function mapShowCorridors(): boolean {
  return envFlag(import.meta.env.VITE_MAP_SHOW_CORRIDORS, false);
}

/** Entrance gate markers on the visitor map (Studio still shows them). */
export function mapShowGates(): boolean {
  return envFlag(import.meta.env.VITE_MAP_SHOW_GATES, false);
}

export const EMPTY_FEATURE_COLLECTION: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
};
