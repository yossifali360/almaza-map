# Feature: Mall Map & Wayfinding

**What this project is:** an interactive indoor map for a shopping mall (City Centre Almaza today). Visitors explore floors, find shops and facilities, and get walking directions. Admins draw the map and catalog in a browser control panel — no app redeploy when units or corridors change.

**For engineers**

| Need | Doc |
|------|-----|
| **Visitor + Admin FE guide** | [FRONTEND-AND-ADMIN.md](./FRONTEND-AND-ADMIN.md) |
| HTTP / DB contracts | [BACKEND-API.md](./BACKEND-API.md) |
| How Studio geometry is saved | [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md) |
| Corridor routing rules | [WALKABLE-AREAS.md](./WALKABLE-AREAS.md) |
| Day-to-day admin ops | [MAP-ADMIN-RUNBOOK.md](./MAP-ADMIN-RUNBOOK.md) |

---

## What the project does

### For mall visitors (public map)

1. **3D indoor map** — Street basemap + extruded shop boxes, logos, facility badges, elevators / escalators / stairs icons.  
2. **Floor switcher** — Jump between levels (ground, 1st, …); only features on that floor are emphasized.  
3. **Side menu browse** — Category → subcategory → shops; plus a **Facilities** list (toilets, ATM, …). Search filters the same set.  
4. **Tap a unit** — POI panel with name / details; fly the camera to it.  
5. **Directions (A → B)** — Pick From and To (map tap or search). The app draws a blue walk line along authored corridors, through **gates** into shops, and across floors via elevator / escalator / stairs when needed. Optional walk animation.  
6. **Wayfinding visuals** — Green = From unit center, red = To unit center; the blue line follows **doors + corridors**, not a straight line through shop interiors.

Data comes live from the API (`places`, `floors`, `categories`, `features`) — not a baked static GeoJSON deploy for day-to-day updates.

### For mall operators (admin SPA)

1. **Places & floors** — Mall center (`location`), floor names and numeric `level`.  
2. **Catalog** — Categories → subcategories → shops (logos); facilities (icons).  
3. **Map Studio** — Draw and edit map objects on the live map:
   - Shop / facilities polygons (and logos)
   - **Walk corridors** (path-network lines) — the only walkable network for directions
   - **Gates** on shop edges (so routes can enter units)
   - **Elevator / escalator / stairs** footprints (linked across floors with `pair_code`)
   - **Dead zones** — solid areas routes must not cross
4. **Features table** — List/edit placed rows without opening Studio.  
5. **Dashboard** — Counts; optional seed from `public/data` (**empty DB only**).

Operators change geometry and catalogs in the admin app; the visitor map picks them up from the API after refresh.

### What must exist to **render** the visitor map

The frontend loads exactly four public endpoints (`src/lib/loadData.ts`):

| API | Minimum needed |
|-----|----------------|
| `GET /api/v1/places` | ≥1 place with `location.{lat,lng}` (map center) |
| `GET /api/v1/floors` | floors with `level` + `name` |
| `GET /api/v1/categories` | category tree (subcategories) for the side menu |
| `GET /api/v1/features` | placed FeatureCollection — polygons/lines/points with `geometry`, `type`, `level` |

Extra props enrich UI/routing: `store_id`, logos, `facility_*`, `path-network` + `gate`, changers + `pair_code`, `dead-zone`.  
Exact JSON and field lists: [BACKEND-API.md](./BACKEND-API.md) **§5** / **§5.6**.

### How operators **edit** the map

1. Admin CRUD for place / floors / catalog (shops, facilities).  
2. **Map Studio** — draw GeoJSON on the floor → `POST`/`PUT` `/api/v1/admin/studio/features` with `geometry` + `x`/`y` (lng/lat) + `level`.  
3. Wire `store_id` / `facility_id` / gates / `pair_code` as needed.  

API sequence: [BACKEND-API.md](./BACKEND-API.md) **§7.0**. Draw UX detail: [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md).

---

## How wayfinding works (product view)

```text
Admin draws walk corridors + gates + escalators/elevators/stairs
                    ↓
Visitor picks From shop → To shop
                    ↓
App builds a graph from corridor lines only
                    ↓
Shortest path (Dijkstra) door → corridor → … → door
                    ↓
Cross floors only via paired escalator / elevator / stairs
                    ↓
Blue route line on the map
```

| Piece | Role |
|-------|------|
| Walk corridor | Where people are allowed to walk (centerline of halls) |
| Gate | Door into a shop; linked with `host_feature_id` |
| Escalator / elevator / stairs | Floor connectors; same `pair_code` upstairs + downstairs |
| Dead zone | Blocked volume (no cutting through) |

There is **no** free-space “walk anywhere on the floor” mesh — routes stay on drawn corridors.

---

## What you can place on the map (object types)

| Type | Looks like | Used for |
|------|------------|----------|
| `shop` (and dining / entertainment variants) | Extruded box + logo | Browse, search, directions endpoints |
| `facilities` | Box + circular icon | Restrooms, ATM, … in menu + map |
| `path-network` | Line (optional dashed preview) | Walking network |
| `gate` | Point on unit edge | Enter/exit shops on a route |
| `elevator` / `escalator` / `stairs` | Grey unit + icon | Change floors on a route |
| `dead-zone` | Dark short extrusion | Routing obstacle |
| `poi` | Pin | Generic point of interest |

---

## How items are placed on the map (X, Y, Z)

Everything on the map sits in **real-world geography**, not a local CAD millimetre grid.

### The three axes

| Axis | In this project | Meaning |
|------|-----------------|--------|
| **X** | `x` in DB / GeoJSON props | **Longitude** (east–west). Example: `31.3651` |
| **Y** | `y` in DB / GeoJSON props | **Latitude** (north–south). Example: `30.0816` |
| **Z** | `level` (and floor’s `level`) | **Which floor** — `0` = ground, `1` = first, `-1` = basement, … |

Rule of thumb from placement code:

> **X = lng, Y = lat, Z = level → GeoJSON when possible.**

There is **no** separate “CAD Z height” stored for routing. The visitor map only fakes 3D by **extruding** flat polygons upward in MapLibre (`fill-extrusion`). That extrusion height is styling, not a stored Z coordinate.

### MapLibre / GeoJSON order (critical)

Coordinates are always:

```text
[longitude, latitude]   →   [X, Y]
```

Never `[lat, lng]` in GeoJSON rings — that puts shapes in the wrong place (often the ocean).

### What gets stored for each object

| Field | Role |
|-------|------|
| **`geometry`** | **Source of truth** for the drawn shape — Polygon / LineString / Point of `[lng, lat]` vertices |
| **`x`, `y`** | Convenience center / pin of the feature (**also lng / lat**), used for logos, attach, labels |
| **`level`** | Floor index (Z) — must match the floor’s `level` so filters work |
| **`floor_id`** | Link to the `floors` row Studio was editing |
| **`placement_status`** | `placed` = visible on the public map (needs non-null `geometry`) |

**Polygons (shops, facilities, escalators, …):** full outline lives in `geometry`. `x`/`y` ≈ centroid of that outline.  
**Lines (walk corridors):** full polyline in `geometry`. `x`/`y` ≈ midpoint.  
**Points (gates, POIs):** `geometry` is a single `[lng, lat]`; `x`/`y` match it.

Example shop:

```json
{
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[31.3650, 30.0815], [31.3652, 30.0815], [31.3652, 30.0817], [31.3650, 30.0817], [31.3650, 30.0815]]]
  },
  "x": 31.3651,
  "y": 30.0816,
  "level": 0,
  "floor_id": "…",
  "placement_status": "placed"
}
```

### How placement happens in Map Studio

```text
Mouse on map
    → MapLibre projects screen → lng/lat (X, Y)
    → TerraDraw builds GeoJSON geometry in [lng, lat]
    → Studio computes x = center lng, y = center lat
    → Saves floor’s level as Z + floor_id
    → Laravel stores geometry + x + y + level
    → Visitor GET /features → same coordinates → MapLibre redraws
```

Steps operators follow:

1. Choose a **floor** (sets `floor_id` + `level` = Z).  
2. Draw polygon / line / point on the map (vertices already in WGS84).  
3. Link catalog if needed (`store_id`, `facility_id`, gate `host_feature_id`, escalator `pair_code`).  
4. Save → `placement_status: placed`.  
5. Visitor map filters by `level` and paints from `geometry`.

### Floors and Z stacking

| Concept | Field |
|---------|--------|
| Floor definition | `floors.level` (e.g. ground = `0`) |
| Feature on that floor | `map_features.level` **same number** |
| Switch floors in UI | Show features where `properties.level` matches active floor |

Cross-floor navigation does **not** use a continuous Z height. Escalator / elevator / stairs on two floors share the same **`pair_code`**; routing jumps between those two footprints.

### Logos and icons (still X/Y)

Shop logos sit at `metadata.logo.{lng, lat}` (or fall back to feature `x`/`y`), with optional size / corner quads — again longitude / latitude on the same map.

### Common mistakes

| Mistake | Result |
|---------|--------|
| Store GeoJSON as `[lat, lng]` | Shape appears far away |
| Set `level` ≠ floor’s `level` | Unit missing on that floor in the visitor UI |
| Only set `x`/`y` with no polygon `geometry` | Shop has no footprint to extrude / route into |
| Expect free walk on the floor fill | Directions only follow drawn **path-network** lines |

Deeper step-by-step (Studio tools, gates, persist): [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md).

---

## Stack

| Layer | Tech | Port |
|-------|------|------|
| Visitor map | Vite + React + MapLibre (`src/`) | **5173** |
| Admin SPA | Vite + React (`admin/`) | **5174** |
| API | Laravel + SQLite (`backend/`) | **8000** |
| Auth (temp) | `ADMIN_TOKEN` → `X-Admin-Token` / Bearer | — |

```
Map Studio (admin) ── save GeoJSON ──► Laravel API ──► SQLite
                                            │
Visitor map ◄── GET /api/v1/places|floors|categories|features
```

Shops are **2D polygons extruded in the browser**, not real 3D CAD models.  
Directions run **in the browser** (`src/lib/routing.ts`) — no server route API.

---

## Admin screens (today)

| Page | Purpose |
|------|---------|
| Dashboard | Counts + seed (careful) |
| Places | Mall root location |
| Floors | Levels |
| Categories / Subcategories | Side-menu tree |
| Shops | Store catalog + logos (`/api/.../stores`) |
| Facilities | Amenity catalog + icons |
| Features | Table CRUD |
| **Map Studio** | Draw / edit map geometry |

**Not in the React admin:** DXF/CSV bulk import, legacy Amenities/Groups pages, Blade `/admin` as the UI.

---

## Run locally

```bash
cd backend && php artisan serve --host=127.0.0.1 --port=8000
npm run dev                          # visitor → :5173
cd admin && npm run dev              # admin → :5174
```

```bash
cd backend && php artisan migrate && php artisan storage:link
# optional empty-DB only:
php artisan map:seed-from-static
```

Set `ADMIN_TOKEN` in `backend/.env`.

---

## Out of scope (for now)

- Live GPS / beacons  
- Production RBAC  
- In-app DXF / DWG import  
- Server-side route calculation  
- Free-space walk mesh (corridors only by design)  
