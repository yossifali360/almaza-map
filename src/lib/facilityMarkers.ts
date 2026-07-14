import type { Map as MaplibreMap } from "maplibre-gl";
import { getFeatureCenter } from "./filterFeatures";
import type { IndoorFeature } from "./types";

const HOST_CLASS = "facility-markers-overlay";
/** Nominal on-map diameter (meters) — shrinks naturally when zooming out. */
const MARKER_DIAMETER_M = 6.5;
const MARKER_MIN_PX = 18;
const MARKER_MAX_PX = 56;

function markerSizePx(
  map: MaplibreMap,
  lng: number,
  lat: number,
): number {
  const halfM = MARKER_DIAMETER_M / 2;
  const dLng = halfM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const a = map.project({ lng, lat });
  const b = map.project({ lng: lng + dLng, lat });
  const px = Math.abs(b.x - a.x) * 2;
  return Math.max(MARKER_MIN_PX, Math.min(MARKER_MAX_PX, px));
}

/** Dark circular badges (white pictograms) matching mall wayfinding style. */
const CHANGER_ICONS: Record<"elevator" | "escalator" | "stairs", string> = {
  elevator: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#3F3F46"/><rect x="20" y="14" width="24" height="36" rx="2" fill="none" stroke="#fff" stroke-width="2.5"/><circle cx="26" cy="32" r="1.8" fill="#fff"/><circle cx="38" cy="32" r="1.8" fill="#fff"/><path d="M28 22h8M28 42h8" stroke="#fff" stroke-width="2" stroke-linecap="round"/><path d="M24 48c0-4 3.5-7 8-7s8 3 8 7" fill="none" stroke="#fff" stroke-width="2"/></svg>`,
  )}`,
  escalator: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#3F3F46"/><circle cx="26" cy="18" r="3.2" fill="#fff"/><path d="M23 24h6l2 6 10 8v4l-12-9-2 9h-4l2-10z" fill="#fff"/><path d="M16 40l28-14" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M18 44h8M26 40h8M34 36h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M40 46l-6 6M40 46h-8" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  )}`,
  stairs: `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="32" fill="#3F3F46"/><path d="M14 46h12v-8h12v-8h12v-8h10v6H52v8H40v8H28v8H14z" fill="#fff"/></svg>`,
  )}`,
};

function asUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const url = raw.trim();
  if (
    url.startsWith("http://") ||
    url.startsWith("https://") ||
    url.startsWith("blob:") ||
    url.startsWith("data:") ||
    url.startsWith("/")
  ) {
    return url;
  }
  return `/${url}`;
}

function changerType(
  props: Record<string, unknown>,
): "elevator" | "escalator" | "stairs" | null {
  const t = String(props.type || "");
  if (t === "elevator" || t === "escalator" || t === "stairs") return t;
  return null;
}

function isFacilityFeature(props: Record<string, unknown>): boolean {
  return (
    String(props.type || "") === "facilities" ||
    Boolean(props.facility_id) ||
    Boolean(props.facility_icon_url)
  );
}

function badgeForFeature(f: GeoJSON.Feature): {
  url: string;
  tone: "facility" | "changer";
} | null {
  const props = (f.properties ?? {}) as Record<string, unknown>;
  const changer = changerType(props);
  if (changer) return { url: CHANGER_ICONS[changer], tone: "changer" };
  if (isFacilityFeature(props)) {
    const url = asUrl(props.facility_icon_url) || asUrl(props.logo_url);
    if (!url) return null;
    return { url, tone: "facility" };
  }
  return null;
}

type MarkerItem = {
  id: string;
  url: string;
  tone: "facility" | "changer";
  lng: number;
  lat: number;
};

/**
 * Circular badges: linked facility icons + elevator / escalator / stairs.
 */
export function syncVisitorFacilityMarkers(
  map: MaplibreMap,
  features: GeoJSON.Feature[],
  activeLevel?: number | null,
): void {
  const parent = map.getContainer();
  let host = parent.querySelector(`.${HOST_CLASS}`) as HTMLDivElement | null;
  if (!host) {
    host = document.createElement("div");
    host.className = HOST_CLASS;
    host.setAttribute("aria-hidden", "true");
    parent.appendChild(host);
  }

  const items: MarkerItem[] = [];
  const seen = new Set<string>();

  for (const feature of features) {
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    if (activeLevel != null && Number.isFinite(activeLevel)) {
      const fl = Number(props.level);
      if (Number.isFinite(fl) && fl !== activeLevel) continue;
    }
    const badge = badgeForFeature(feature);
    if (!badge) continue;
    const id = String(props.id ?? feature.id ?? "");
    if (!id || seen.has(id)) continue;

    const center =
      getFeatureCenter(feature as IndoorFeature) ||
      (Number.isFinite(Number(props.x)) && Number.isFinite(Number(props.y))
        ? ([Number(props.x), Number(props.y)] as [number, number])
        : null);
    if (!center) continue;

    seen.add(id);
    items.push({
      id,
      url: badge.url,
      tone: badge.tone,
      lng: center[0],
      lat: center[1],
    });
  }

  type HostEl = HTMLDivElement & {
    __facilityPaint?: () => void;
    __facilityItems?: MarkerItem[];
  };
  const hostEl = host as HostEl;
  hostEl.__facilityItems = items;

  const keep = new Set(items.map((i) => i.id));
  for (const el of [...host.querySelectorAll<HTMLElement>("[data-facility-id]")]) {
    const id = el.getAttribute("data-facility-id") || "";
    if (!keep.has(id)) el.remove();
  }

  for (const item of items) {
    let wrap = host.querySelector(
      `[data-facility-id="${CSS.escape(item.id)}"]`,
    ) as HTMLDivElement | null;
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.dataset.facilityId = item.id;
      const img = document.createElement("img");
      img.alt = "";
      img.draggable = false;
      wrap.appendChild(img);
      host.appendChild(wrap);
    }
    wrap.className =
      item.tone === "changer"
        ? "facility-map-marker facility-map-marker--changer"
        : "facility-map-marker";
    const img = wrap.querySelector("img");
    if (img && img.getAttribute("src") !== item.url) img.src = item.url;
  }

  const paint = () => {
    const live = hostEl.__facilityItems || [];
    for (const item of live) {
      const wrap = host.querySelector(
        `[data-facility-id="${CSS.escape(item.id)}"]`,
      ) as HTMLDivElement | null;
      if (!wrap) continue;
      const size = markerSizePx(map, item.lng, item.lat);
      const p = map.project({ lng: item.lng, lat: item.lat });
      wrap.style.width = `${size}px`;
      wrap.style.height = `${size}px`;
      wrap.style.transform = `translate(${p.x - size / 2}px, ${p.y - size / 2}px)`;
    }
  };

  if (hostEl.__facilityPaint) map.off("render", hostEl.__facilityPaint);
  hostEl.__facilityPaint = paint;
  map.on("render", paint);
  paint();
}

export function clearVisitorFacilityMarkers(map: MaplibreMap): void {
  const host = map.getContainer().querySelector(`.${HOST_CLASS}`);
  const paint = (
    host as (HTMLDivElement & { __facilityPaint?: () => void }) | null
  )?.__facilityPaint;
  if (paint) map.off("render", paint);
  host?.remove();
}

export { CHANGER_ICONS };
