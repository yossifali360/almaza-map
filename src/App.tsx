import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map } from "maplibre-gl";
import { MapView } from "./components/MapView";
import { SearchBar } from "./components/SearchBar";
import { FloorSwitcher } from "./components/FloorSwitcher";
import { BottomNav } from "./components/BottomNav";
import { CategoriesPanel } from "./components/CategoriesPanel";
import { PoiDetailPanel } from "./components/PoiDetailPanel";
import { SearchResults } from "./components/SearchResults";
import { FindCarPanel } from "./components/FindCarPanel";
import { MorePanel } from "./components/MorePanel";
import { DirectionsPanel } from "./components/DirectionsPanel";
import { loadAppData, type AppData } from "./lib/loadData";
import type { IndoorFeature, PanelMode } from "./lib/types";
import {
  featureTitle,
  filterByQuery,
  findParkingByBay,
} from "./lib/filterFeatures";
import { findFloorByLevel } from "./lib/floors";
import {
  computeRoute,
  explainNoRoute,
  noRouteHint,
  warmupRoutingGraph,
  type RouteStep,
} from "./lib/routing";
import { WalkAnimation, type WalkStatus } from "./lib/walkAnimation";
import { setRouteData, setWalkVisuals } from "./lib/style";
import "./styles/app.css";

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

type RouteSlot = "from" | "to";

function fitRoute(map: Map, fc: GeoJSON.FeatureCollection) {
  const geom = fc.features[0]?.geometry;
  if (!geom || geom.type !== "LineString") return;
  const coords = geom.coordinates as [number, number][];
  if (coords.length < 2) return;
  let minLng = coords[0][0];
  let minLat = coords[0][1];
  let maxLng = coords[0][0];
  let maxLat = coords[0][1];
  for (const [lng, lat] of coords) {
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }
  map.fitBounds(
    [
      [minLng, minLat],
      [maxLng, maxLat],
    ],
    {
      // Keep path above the tall directions drawer / bottom nav
      padding: { top: 120, bottom: 340, left: 48, right: 72 },
      duration: 800,
      maxZoom: 19,
    }
  );
}

export default function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [query, setQuery] = useState("");
  const [panel, setPanel] = useState<PanelMode>("none");
  const [selected, setSelected] = useState<IndoorFeature | null>(null);
  const [routeFrom, setRouteFrom] = useState<IndoorFeature | null>(null);
  const [routeTo, setRouteTo] = useState<IndoorFeature | null>(null);
  const [activeSlot, setActiveSlot] = useState<RouteSlot>("from");
  const [route, setRoute] = useState<GeoJSON.FeatureCollection | null>(null);
  const [routeSteps, setRouteSteps] = useState<RouteStep[]>([]);
  const [routeHint, setRouteHint] = useState<string | null>(null);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [directionsMode, setDirectionsMode] = useState(false);
  const [walkStatus, setWalkStatus] = useState<WalkStatus>("idle");
  const [walkProgress, setWalkProgress] = useState(0);
  const [floorFade, setFloorFade] = useState(false);
  const [floorFadeLabel, setFloorFadeLabel] = useState("");
  const [carMsg, setCarMsg] = useState<string | undefined>();
  const mapRef = useRef<Map | null>(null);
  const walkRef = useRef<WalkAnimation | null>(null);
  const routingBusyRef = useRef(false);
  const fullRouteRef = useRef<GeoJSON.FeatureCollection | null>(null);

  const clearWalk = useCallback(() => {
    walkRef.current?.destroy();
    walkRef.current = null;
    setWalkStatus("idle");
    setWalkProgress(0);
    setFloorFade(false);
    if (mapRef.current?.getStyle()) {
      setWalkVisuals(mapRef.current, null);
      if (fullRouteRef.current) {
        setRouteData(mapRef.current, fullRouteRef.current);
      }
    }
  }, []);

  const clearRoute = useCallback(() => {
    clearWalk();
    setRoute(null);
    setRouteSteps([]);
    setRouteHint(null);
    fullRouteRef.current = null;
    setFloorFade(false);
  }, [clearWalk]);

  useEffect(() => {
    return () => {
      walkRef.current?.destroy();
      walkRef.current = null;
    };
  }, []);

  useEffect(() => {
    loadAppData()
      .then((d) => {
        setData(d);
        const first = d.floors.find((f) => f.name === "1st") || d.floors[0];
        if (first) setLevel(first.level);
        window.setTimeout(() => {
          try {
            warmupRoutingGraph(d.features.features);
          } catch (e) {
            console.warn("[routing warmup]", e);
          }
        }, 0);
      })
      .catch((e: Error) => setError(e.message || "Failed to load map data"));
  }, []);

  const searchResults = useMemo(() => {
    if (!data || !query.trim()) return [];
    return filterByQuery(data.features.features, query, data.amenities);
  }, [data, query]);

  const buildHint = useCallback(
    (
      result: NonNullable<ReturnType<typeof computeRoute>>,
      from: IndoorFeature,
      to: IndoorFeature
    ) => {
      if (!data) return null;
      const fromFloor = findFloorByLevel(
        data.floors,
        Number(from.properties?.level ?? 0)
      );
      const toFloor = findFloorByLevel(
        data.floors,
        Number(to.properties?.level ?? 0)
      );
      if (!result.usedLevelChanger) {
        return `Corridor route · ${featureTitle(from)} → ${featureTitle(to)}`;
      }
      const via =
        result.changerTypes.length > 0
          ? result.changerTypes.join(" / ")
          : "elevator / escalator";
      return `Uses ${via} · ${fromFloor?.name || "start"} → ${toFloor?.name || "destination"}`;
    },
    [data]
  );

  const openDirections = useCallback((slot?: RouteSlot) => {
    setDirectionsMode(true);
    if (slot) setActiveSlot(slot);
    setPanel("directions");
  }, []);

  const runRoute = useCallback(
    (from: IndoorFeature, to: IndoorFeature) => {
      if (!data || routingBusyRef.current) return;
      routingBusyRef.current = true;
      setRoutingBusy(true);
      setRouteHint(null);
      setDirectionsMode(true);
      setPanel("directions");

      window.setTimeout(() => {
        try {
          clearWalk();
          const result = computeRoute(data.features.features, from, to);
          if (!result) {
            setRoute(null);
            setRouteSteps([]);
            setRouteHint(
              noRouteHint(explainNoRoute(data.features.features, from, to))
            );
            return;
          }

          setRoute(result.geojson);
          setRouteSteps(result.steps);
          fullRouteRef.current = result.geojson;
          setRouteHint(buildHint(result, from, to));

          const startLevel = Number(from.properties?.level ?? level);
          setLevel(startLevel);

          // Fit after paint so the route layer is on-screen above the drawer
          requestAnimationFrame(() => {
            if (mapRef.current) fitRoute(mapRef.current, result.geojson);
          });
        } catch (e) {
          console.error("[route]", e);
          setRoute(null);
          setRouteSteps([]);
          setRouteHint("Routing failed. Please try again.");
        } finally {
          routingBusyRef.current = false;
          setRoutingBusy(false);
        }
      }, 30);
    },
    [data, level, buildHint, clearWalk]
  );

  const playWalk = useCallback(() => {
    const map = mapRef.current;
    if (!map?.getStyle() || routeSteps.length < 2) return;

    // Free the map view while walking
    setPanel("none");
    setDirectionsMode(false);

    if (walkRef.current && walkStatus === "paused") {
      walkRef.current.play();
      return;
    }

    clearWalk();
    const anim = new WalkAnimation({
      map,
      steps: routeSteps,
      speedMps: 14,
      pitch: 55,
      zoom: 18.8,
      onFloorChange: (lvl) => setLevel(lvl),
      onFloorTransition: async (info, { switchFloor }) => {
        const via =
          info.changerType === "escalator"
            ? "escalator"
            : info.changerType === "elevator"
              ? "elevator"
              : "level change";
        const toFloor = data
          ? findFloorByLevel(data.floors, info.toLevel)
          : undefined;
        setFloorFadeLabel(
          `Taking ${via} to ${toFloor?.name || `level ${info.toLevel}`}…`
        );
        setFloorFade(true);
        await sleep(520);
        switchFloor();
        await sleep(180);
        setFloorFade(false);
        await sleep(480);
      },
      onProgress: (t) => setWalkProgress(t),
      onStatus: (s) => {
        setWalkStatus(s);
        if (s === "done") {
          if (fullRouteRef.current && map.getStyle()) {
            setRouteData(map, fullRouteRef.current);
          }
          setDirectionsMode(true);
          setPanel("directions");
        }
      },
      onLegChange: (leg) => {
        if (!map.getStyle()) return;
        // Show only this floor's path during the walk
        setRouteData(map, {
          type: "FeatureCollection",
          features: [
            {
              type: "Feature",
              properties: { type: "route", leg: leg.legIndex },
              geometry: {
                type: "LineString",
                coordinates:
                  leg.coordinates.length >= 2
                    ? leg.coordinates
                    : [
                        leg.coordinates[0] || [0, 0],
                        leg.coordinates[0] || [0, 0],
                      ],
              },
            },
          ],
        });
      },
      onFrame: (frame) => {
        setWalkVisuals(map, {
          lng: frame.lng,
          lat: frame.lat,
          bearing: frame.bearing,
          trail: frame.trail,
        });
      },
    });
    walkRef.current = anim;
    anim.play();
  }, [routeSteps, walkStatus, clearWalk, data]);

  const pauseWalk = useCallback(() => {
    walkRef.current?.pause();
  }, []);

  const stopWalk = useCallback(() => {
    walkRef.current?.stop();
    setFloorFade(false);
    if (mapRef.current?.getStyle()) {
      setWalkVisuals(mapRef.current, null);
      if (fullRouteRef.current) {
        setRouteData(mapRef.current, fullRouteRef.current);
      }
    }
    setWalkStatus("idle");
    setWalkProgress(0);
    if (route && mapRef.current) fitRoute(mapRef.current, route);
    setDirectionsMode(true);
    setPanel("directions");
  }, [route]);

  const walking =
    walkStatus === "playing" || walkStatus === "paused";

  const applyPickedPlace = useCallback(
    (f: IndoorFeature, slot: RouteSlot) => {
      setDirectionsMode(true);
      if (slot === "from") {
        setRouteFrom(f);
        setActiveSlot("to");
        setPanel("directions");
        if (routeTo) runRoute(f, routeTo);
      } else {
        setRouteTo(f);
        setPanel("directions");
        if (routeFrom) runRoute(routeFrom, f);
      }
      if (f.properties?.level != null) setLevel(Number(f.properties.level));
    },
    [routeFrom, routeTo, runRoute]
  );

  const selectFeature = useCallback(
    (f: IndoorFeature) => {
      setSelected(f);
      setQuery("");

      // Directions mode stays active while searching, so picks fill From/To
      if (directionsMode || panel === "directions") {
        applyPickedPlace(f, activeSlot);
        return;
      }

      if (f.properties?.level != null) setLevel(Number(f.properties.level));
      setPanel("poi");
    },
    [directionsMode, panel, activeSlot, applyPickedPlace]
  );

  const handleFindBay = useCallback(
    (bay: string) => {
      if (!data) return;
      const found = findParkingByBay(data.features.features, bay);
      if (!found) {
        setCarMsg("Bay not found. Try another number.");
        return;
      }
      setCarMsg(undefined);
      selectFeature(found);
    },
    [data, selectFeature]
  );

  if (error) {
    return (
      <div className="boot-screen">
        <p className="error-msg">{error}</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="boot-screen">
        <div className="boot-logo">City Centre Almaza</div>
        <p>Initiating the app, please wait...</p>
      </div>
    );
  }

  const bottomTab =
    panel === "categories"
      ? "categories"
      : panel === "findcar"
        ? "findcar"
        : panel === "more" || panel === "directions"
          ? "more"
          : null;

  return (
    <div className="app">
      <MapView
        data={data}
        level={level}
        selected={selected}
        routeFrom={routeFrom}
        routeTo={routeTo}
        route={route}
        onSelectFeature={selectFeature}
        onMapReady={(m) => {
          mapRef.current = m;
        }}
      />

      <div className="overlay top">
        <SearchBar
          value={query}
          onChange={(v) => {
            setQuery(v);
            if (v.trim()) {
              setPanel("search");
            } else if (panel === "search") {
              setPanel(directionsMode ? "directions" : "none");
            }
          }}
          onFocus={() => {
            if (query.trim()) setPanel("search");
          }}
          onClear={() => {
            setQuery("");
            if (panel === "search") {
              setPanel(directionsMode ? "directions" : "none");
            }
          }}
        />
        {directionsMode && !(routeFrom && routeTo) ? (
          <div className="picking-banner">
            Selecting <strong>{activeSlot === "from" ? "start" : "destination"}</strong> —
            tap the map or search
          </div>
        ) : null}
      </div>

      <FloorSwitcher
        floors={data.floors}
        level={level}
        onChange={(lvl) => {
          setLevel(lvl);
          if (
            selected &&
            selected.properties?.level != null &&
            Number(selected.properties.level) !== lvl
          ) {
            setSelected(null);
            if (panel === "poi") setPanel("none");
          }
        }}
      />

      <div
        className={floorFade ? "floor-fade visible" : "floor-fade"}
        aria-hidden={!floorFade}
      >
        <div className="floor-fade-card">
          <div className="floor-fade-icon">⇅</div>
          <p>{floorFadeLabel || "Changing floor…"}</p>
        </div>
      </div>

      <button
        type="button"
        className="locate-btn"
        aria-label="Reset bearing to north"
        onClick={() => {
          mapRef.current?.easeTo({ bearing: 0, pitch: 26, duration: 500 });
        }}
      >
        <span className="crosshair" />
      </button>

      <div className="overlay bottom">
        {walking ? (
          <div className="walk-hud">
            <div className="walk-progress">
              <div
                className="walk-progress-bar"
                style={{ width: `${Math.round(walkProgress * 100)}%` }}
              />
            </div>
            <div className="walk-hud-buttons">
              {walkStatus === "playing" ? (
                <button type="button" className="secondary-btn" onClick={pauseWalk}>
                  Pause
                </button>
              ) : (
                <button type="button" className="secondary-btn" onClick={playWalk}>
                  Resume
                </button>
              )}
              <button type="button" className="ghost-btn" onClick={stopWalk}>
                Stop
              </button>
            </div>
          </div>
        ) : null}

        {panel === "categories" && (
          <CategoriesPanel
            features={data.features.features}
            amenities={data.amenities}
            onSelect={selectFeature}
            onClose={() => setPanel("none")}
          />
        )}
        {panel === "search" && (
          <SearchResults
            query={query}
            results={searchResults}
            amenities={data.amenities}
            onSelect={selectFeature}
            onClose={() => setPanel("none")}
          />
        )}
        {panel === "poi" && selected && (
          <PoiDetailPanel
            feature={selected}
            amenities={data.amenities}
            floors={data.floors}
            onClose={() => {
              setPanel("none");
              setSelected(null);
            }}
            onStartFromHere={() => {
              setRouteFrom(selected);
              setActiveSlot("to");
              openDirections("to");
              setRouteHint("Now choose where you want to go.");
              clearRoute();
            }}
            onGoHere={() => {
              setRouteTo(selected);
              if (routeFrom) {
                runRoute(routeFrom, selected);
              } else {
                openDirections("from");
                setRouteHint("Now choose your starting point.");
                clearRoute();
              }
            }}
          />
        )}
        {panel === "directions" && !walking && (
          <DirectionsPanel
            from={routeFrom}
            to={routeTo}
            activeSlot={activeSlot}
            routingBusy={routingBusy}
            routeHint={routeHint}
            hasRoute={Boolean(route && routeSteps.length >= 2)}
            walkStatus={walkStatus}
            walkProgress={walkProgress}
            onSelectSlot={setActiveSlot}
            onClearSlot={(slot) => {
              if (slot === "from") setRouteFrom(null);
              else setRouteTo(null);
              clearRoute();
              setActiveSlot(slot);
              setDirectionsMode(true);
            }}
            onSwap={() => {
              setRouteFrom(routeTo);
              setRouteTo(routeFrom);
              clearRoute();
              if (routeTo && routeFrom) runRoute(routeTo, routeFrom);
            }}
            onShowRoute={() => {
              if (routeFrom && routeTo) runRoute(routeFrom, routeTo);
            }}
            onPlayWalk={playWalk}
            onPauseWalk={pauseWalk}
            onStopWalk={stopWalk}
            onClose={() => {
              setDirectionsMode(false);
              setPanel("none");
            }}
          />
        )}
        {panel === "findcar" && (
          <FindCarPanel
            onSearch={handleFindBay}
            onClose={() => setPanel("none")}
            message={carMsg}
          />
        )}
        {panel === "more" && (
          <MorePanel
            onClose={() => setPanel("none")}
            onDirections={() => {
              openDirections(routeFrom ? "to" : "from");
            }}
            onResetNorth={() => {
              mapRef.current?.easeTo({
                bearing: -87,
                pitch: 26,
                center: [data.place.location.lng, data.place.location.lat],
                zoom: 17,
                duration: 700,
              });
              setPanel("none");
            }}
            onClearRoute={() => {
              clearRoute();
              setRouteFrom(null);
              setRouteTo(null);
              setDirectionsMode(false);
              setPanel("none");
            }}
          />
        )}
        {!walking ? (
          <BottomNav
            active={bottomTab}
            onSelect={(tab) => {
              setDirectionsMode(false);
              setPanel((p) => (p === tab ? "none" : tab));
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
