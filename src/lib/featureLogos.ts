import type { Map as MaplibreMap } from 'maplibre-gl';

type LogoCorners = [[number, number], [number, number], [number, number], [number, number]];

function asLogoUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const url = raw.trim();
  // Backend returns `/storage/...` — proxy via API host when needed
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/storage/')) {
    // Prefer same-origin if proxied; otherwise hit Laravel directly in local dev
    return url;
  }
  return url.startsWith('/') ? url : `/${url}`;
}

function parseCorners(raw: unknown): LogoCorners | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const out: [number, number][] = [];
  for (const c of raw) {
    if (!Array.isArray(c) || c.length < 2) return null;
    const lng = Number(c[0]);
    const lat = Number(c[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    out.push([lng, lat]);
  }
  return out as LogoCorners;
}

function fallbackCorners(lng: number, lat: number, size: number): LogoCorners {
  const meters = 4 * Math.max(0.2, size);
  const halfW = meters / (111320 * Math.cos((lat * Math.PI) / 180)) / 2;
  const halfH = meters / 110540 / 2;
  return [
    [lng - halfW, lat + halfH],
    [lng + halfW, lat + halfH],
    [lng + halfW, lat - halfH],
    [lng - halfW, lat - halfH],
  ];
}

function sourceId(featureId: string) {
  return `visitor-logo-${featureId}`;
}
function layerId(featureId: string) {
  return `visitor-logo-layer-${featureId}`;
}

function removeLogo(map: MaplibreMap, featureId: string) {
  const lid = layerId(featureId);
  const sid = sourceId(featureId);
  if (map.getLayer(lid)) map.removeLayer(lid);
  if (map.getSource(sid)) map.removeSource(sid);
  logoUrlById.delete(featureId);
}

const logoUrlById = new Map<string, string>();

/**
 * Georeferenced store logos (MapLibre image sources with lng/lat corners).
 * Facilities + elevators/escalators/stairs use circular HTML badges instead.
 */
export async function syncVisitorStoreLogos(
  map: MaplibreMap,
  features: GeoJSON.Feature[],
  activeLevel?: number | null,
): Promise<void> {
  const keep = new Set<string>();

  for (const feature of features) {
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    // Facilities use circular badge markers — not stretched unit logos
    if (
      String(props.type || "") === "facilities" ||
      props.facility_id ||
      props.facility_icon_url
    ) {
      continue;
    }
    const logoUrl = asLogoUrl(props.logo_url);
    if (!logoUrl) continue;

    if (activeLevel != null && Number.isFinite(activeLevel)) {
      const fl = Number(props.level);
      if (Number.isFinite(fl) && fl !== activeLevel) continue;
    }

    const id = String(props.id ?? feature.id ?? "");
    if (!id) continue;

    let corners = parseCorners(props.logo_corners);
    if (!corners) {
      const meta = props.metadata as { logo?: { corners?: unknown } } | undefined;
      corners = parseCorners(meta?.logo?.corners);
    }
    if (!corners) {
      const lng = Number(props.logo_lng ?? props.x);
      const lat = Number(props.logo_lat ?? props.y);
      const size = Number(props.logo_size ?? (props.facility_id ? 0.4 : 0.45));
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      corners = fallbackCorners(lng, lat, Number.isFinite(size) ? size : 0.45);
    }

    keep.add(id);
    const sid = sourceId(id);
    const lid = layerId(id);
    const existing = map.getSource(sid) as
      | { setCoordinates?: (c: LogoCorners) => void }
      | undefined;
    const sameUrl = logoUrlById.get(id) === logoUrl;

    if (existing?.setCoordinates && sameUrl) {
      existing.setCoordinates(corners);
      if (!map.getLayer(lid)) {
        map.addLayer({
          id: lid,
          type: "raster",
          source: sid,
          paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
        });
      }
    } else {
      removeLogo(map, id);
      map.addSource(sid, {
        type: "image",
        url: logoUrl,
        coordinates: corners,
      });
      logoUrlById.set(id, logoUrl);
      map.addLayer({
        id: lid,
        type: "raster",
        source: sid,
        paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
      });
    }
  }

  for (const layer of map.getStyle()?.layers ?? []) {
    if (!layer.id.startsWith("visitor-logo-layer-")) continue;
    const fid = layer.id.slice("visitor-logo-layer-".length);
    if (!keep.has(fid)) removeLogo(map, fid);
  }
}

