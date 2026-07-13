import { useEffect, useRef } from "react";
import type { GeoJSONSource, Map, MapMouseEvent } from "maplibre-gl";
import type { AppData } from "../lib/loadData";
import type { Amenity, IndoorFeature } from "../lib/types";
import { amenityFileName } from "../lib/loadData";
import { buildAlmazaStyle } from "../lib/almazaStyle";
import {
  applyFloorLevel,
  setEndpoints,
  setHighlight,
  setRouteData,
} from "../lib/style";
import { getFeatureCenter } from "../lib/filterFeatures";
import { syncVisitorStoreLogos } from "../lib/featureLogos";
import { EMPTY_FEATURE_COLLECTION, mapShowFeatures } from "../lib/mapEnv";
import { buildLevelChangerSteps } from "../lib/levelChangerMesh";

type MapLibreNS = typeof import("maplibre-gl");

function getMapLibre(): MapLibreNS {
  const g = window as unknown as { maplibregl?: MapLibreNS };
  if (!g.maplibregl) {
    throw new Error("maplibre-gl global not loaded");
  }
  return g.maplibregl;
}

function syncLevelChangerSteps(
  map: Map,
  features: GeoJSON.Feature[],
  level: number
) {
  const src = map.getSource("level-changer-steps") as GeoJSONSource | undefined;
  if (!src) return;
  if (!mapShowFeatures()) {
    src.setData(EMPTY_FEATURE_COLLECTION);
    return;
  }
  src.setData(buildLevelChangerSteps(features, level));
}

type Props = {
  data: AppData;
  level: number;
  selected: IndoorFeature | null;
  routeFrom: IndoorFeature | null;
  routeTo: IndoorFeature | null;
  route: GeoJSON.FeatureCollection | null;
  onSelectFeature: (feature: IndoorFeature) => void;
  onMapReady: (map: Map) => void;
};

async function loadAmenityImages(map: Map, amenities: Amenity[]) {
  await Promise.all(
    amenities.map(
      (a) =>
        new Promise<void>((resolve) => {
          if (map.hasImage(a.id)) {
            resolve();
            return;
          }
          map.loadImage(amenityFileName(a.id), (err, image) => {
            if (!err && image && !map.hasImage(a.id)) {
              map.addImage(a.id, image, { sdf: false });
            }
            resolve();
          });
        })
    )
  );
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string") return (value as T) ?? fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function MapView({
  data,
  level,
  selected,
  routeFrom,
  routeTo,
  route,
  onSelectFeature,
  onMapReady,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map | null>(null);
  const levelRef = useRef(level);
  const onSelectRef = useRef(onSelectFeature);
  const onReadyRef = useRef(onMapReady);
  levelRef.current = level;
  onSelectRef.current = onSelectFeature;
  onReadyRef.current = onMapReady;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const maplibregl = getMapLibre();
    const center: [number, number] = [
      data.place.location.lng,
      data.place.location.lat,
    ];
    const style = buildAlmazaStyle(center);

    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center,
      zoom: 17,
      pitch: 26,
      bearing: -87,
      attributionControl: true,
      maxPitch: 60,
      failIfMajorPerformanceCaveat: false,
    });

    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: false,
        showZoom: false,
      }),
      "bottom-right"
    );

    mapRef.current = map;
    window.__almazaMap = map;

    const onError = (e: { error?: Error; message?: string }) => {
      console.warn("[map]", e.error || e.message || e);
    };
    map.on("error", onError);

    let setupDone = false;
    const finishSetup = async () => {
      if (setupDone || !mapRef.current) return;
      setupDone = true;

      try {
        const main = map.getSource("main") as GeoJSONSource | undefined;
        if (main) {
          main.setData(
            mapShowFeatures()
              ? (data.features as GeoJSON.FeatureCollection)
              : EMPTY_FEATURE_COLLECTION
          );
        }
        syncLevelChangerSteps(
          map,
          data.features.features as GeoJSON.Feature[],
          levelRef.current
        );

        await loadAmenityImages(map, data.amenities);
        if (mapShowFeatures()) {
          await syncVisitorStoreLogos(
            map,
            data.features.features as GeoJSON.Feature[],
            levelRef.current
          );
        }
        applyFloorLevel(map, levelRef.current);

        map.resize();
        map.jumpTo({ center, zoom: 17, pitch: 26, bearing: -87 });
        onReadyRef.current(map);
      } catch (err) {
        console.error("[map setup]", err);
        setupDone = false;
      }
    };

    map.once("style.load", () => {
      void finishSetup();
    });
    map.once("load", () => {
      void finishSetup();
    });
    setTimeout(() => {
      if (map.getStyle()) void finishSetup();
    }, 1200);

    const clickable = [
      "mall-shop",
      "mall-shop-booth",
      "mall-dining",
      "mall-entertainment",
      "mall-anchor-shop",
      "mall-facilities",
      "mall-pois-icons",
      "mall-pois-labels",
      "mall-levelchangers",
      "mall-escalator-stairs-base",
      "mall-parking_bays0",
    ];

    map.on("click", (e: MapMouseEvent) => {
      const layers = clickable.filter((id) => map.getLayer(id));
      const feats = map.queryRenderedFeatures(e.point, { layers });
      if (!feats.length) return;
      const raw = feats[0];
      const props = raw.properties || {};

      const feature: IndoorFeature = {
        type: "Feature",
        geometry: raw.geometry as GeoJSON.Geometry,
        properties: {
          ...props,
          id: props.id != null ? String(props.id) : undefined,
          type: props.type != null ? String(props.type) : undefined,
          title: props.title != null ? String(props.title) : undefined,
          amenity: props.amenity != null ? String(props.amenity) : undefined,
          level: props.level != null ? Number(props.level) : undefined,
          title_i18n: parseJson<{ en?: string; ar?: string } | undefined>(
            props.title_i18n,
            undefined
          ),
          metadata: parseJson<Record<string, unknown>>(props.metadata, {}),
        },
      };

      const id = String(props.id || "");
      const fromData =
        data.features.features.find(
          (f: IndoorFeature) => f.properties?.id === id
        ) ||
        data.features.features.find((f: IndoorFeature) => {
          if (f.properties?.type !== "poi" || !f.properties?.title) return false;
          if (Number(f.properties.level) !== Number(props.level)) return false;
          const c = getFeatureCenter(f);
          if (!c) return false;
          return Math.hypot(c[0] - e.lngLat.lng, c[1] - e.lngLat.lat) < 0.00012;
        });

      onSelectRef.current(fromData || feature);
    });

    return () => {
      map.off("error", onError);
      map.remove();
      mapRef.current = null;
      delete window.__almazaMap;
    };
  }, [data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getStyle()) return;
    applyFloorLevel(map, level);
    syncLevelChangerSteps(
      map,
      data.features.features as GeoJSON.Feature[],
      level
    );
    if (mapShowFeatures()) {
      void syncVisitorStoreLogos(
        map,
        data.features.features as GeoJSON.Feature[],
        level
      );
    }
  }, [level, data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getStyle()) return;
    const onThisFloor =
      selected &&
      (selected.properties?.level == null ||
        Number(selected.properties.level) === level);
    setHighlight(map, onThisFloor ? selected : null);
    if (onThisFloor && selected) {
      const c = getFeatureCenter(selected);
      if (c) {
        map.easeTo({
          center: c,
          zoom: Math.max(map.getZoom(), 18),
          duration: 700,
        });
      }
    }
  }, [selected, level]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getStyle()) return;
    setRouteData(map, route);
  }, [route]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getStyle()) return;
    setEndpoints(map, routeFrom, routeTo);
  }, [routeFrom, routeTo]);

  return <div ref={containerRef} className="map-root" />;
}
