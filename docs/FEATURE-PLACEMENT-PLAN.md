# Feature placement plan — how we put things on the map

This is the detailed plan for **what a Feature is**, **where it lives (lat/lng)**, **how we draw it in Map Studio**, and **how that drawing is saved**.

For full **DB tables, relations, and admin/public HTTP contracts** (rebuild guide), see **[BACKEND-API.md](./BACKEND-API.md)**.

---

## 1. Big picture

```text
┌─────────────┐     draw polygons / lines / points      ┌──────────────────┐
│  Map Studio │ ───────────────────────────────────────►│  GeoJSON geometry │
│  (admin)    │     in WGS84 [lng, lat]                 │  + x,y (lng,lat)  │
└─────────────┘                                         └────────┬─────────┘
                                                                 │
                                                                 ▼ POST/PUT
                                                        ┌──────────────────┐
                                                        │  map_features DB │
                                                        │  geometry (JSON) │
                                                        │  x, y, level, …  │
                                                        └────────┬─────────┘
                                                                 │
                                                                 ▼ GET /features
┌─────────────┐     MapLibre fill-extrusion / lines     ┌──────────────────┐
│ Visitor map │ ◄───────────────────────────────────────│ FeatureCollection│
└─────────────┘                                         └──────────────────┘
```

**There is one coordinate system on the live map: WGS84 longitude / latitude.**

We do **not** store drawing as CAD local millimetres for rendering. Optional `cad_geometry` is legacy (old DXF pipelines); the React admin authoring path is GeoJSON in Map Studio only.

---

## 2. What is a “Feature”?

A **Feature** is one map object: a shop box, a corridor line, a gate pin, an elevator footprint, etc.

### DB table: `map_features`

| Column | Meaning |
|--------|---------|
| `id` | UUID |
| `type` | `shop`, `path-network`, `gate`, `elevator`, `escalator`, `stairs`, … |
| `class` | Often `path`, `gate` (routing helpers) |
| `level` | Numeric floor Z (matches `floors.level`) |
| `floor_id` | FK to `floors` row |
| `store_id` | Optional FK to catalog store (name, logo, subcategory) |
| `facility_id` | Optional FK to Facilities catalog item (toilets, ATM, …) |
| `title` / `title_i18n` | Display name |
| **`geometry`** | **Full GeoJSON geometry** (Polygon / LineString / Point) — **source of truth for drawing** |
| **`x`, `y`** | Center / pin: **`x = longitude`, `y = latitude`** (not CAD x/y) |
| `placement_status` | `placed` (visible on public map) or `unplaced` |
| `cad_geometry` | Optional local CAD coords (import only) |
| `metadata` | Extra JSON (e.g. logo placement) |
| `properties_extra` | Extra props merged into API (`pair_code`, `host_feature_id`) |

Authoritative comment in code (`FeaturePlacementService`):

> **X = lng, Y = lat, Z = level → GeoJSON when possible.**

---

## 3. Coordinates — lat/lng or x/y?

### Answer (short)

| Question | Answer |
|----------|--------|
| Do we place with lat/lng? | **Yes — WGS84.** |
| GeoJSON / MapLibre order? | **`[lng, lat]`** always. |
| What are DB `x` and `y`? | Shortcuts for **lng** and **lat** (center of the feature). |
| Is the drawn shape stored as x,y alone? | **No.** The full outline/path is in **`geometry`**. |
| Is `x,y` enough for a shop? | Only for a **Point**. Polygons need the full ring in `geometry`. |

### Example

Shop polygon saved as:

```json
{
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[31.3650, 30.0815], [31.3652, 30.0815], [31.3652, 30.0817], [31.3650, 30.0817], [31.3650, 30.0815]]]
  },
  "x": 31.3651,
  "y": 30.0816,
  "level": 0
}
```

- Each vertex = real world **[longitude, latitude]**  
- `x`/`y` = centroid of that polygon (also lng/lat)  
- Visitor map extrudes using **`geometry`**, not a flat x,y grid  

### Common mistake

People write Google-style `{ lat, lng }` into GeoJSON coordinates → shapes appear in the ocean.  
Correct: **`coordinates: [lng, lat]`**.

---

## 4. Feature types and how they look on the map

Object **type** in Map Studio is the **map role**, not the catalog category (Shop / Dine / Entertainment come from Categories → Subcategories → Stores).

| `type` | Geometry | How visitor map draws it |
|--------|----------|---------------------------|
| `shop` | Polygon | Default unit extrusion (teal) — attach a Store for category |
| `facilities` | Polygon | Facility extrusion — attach a Facility from the Facilities list |
| `dead-zone` | Polygon | Not walkable (blocks route shortcuts); optional title label |
| `path-network` | LineString | Corridor centerline (routing — required for directions) |
| `gate` | Point | Snap on shop edge; routing entrance |
| `elevator` | Polygon | Grey extrusion |
| `escalator`, `stairs` | Polygon | Base + stepped mesh |
| `poi` | Point | Icon / label |

**Floor stacking:** filter/paint by `properties.level` (and Studio by `floor_id`).

**Cross-floor shafts:** same `pair_code` on elevator/escalator/stairs on different floors → routing can go vertical.

**Visitor catalog:** Categories → Subcategories → Stores (linked via `store_id` / `subcategory_id`).

---

## 5. How we draw in Map Studio (step by step)

**UI:** Admin → Map Studio (`admin/src/modules/studio/MapStudioPage.tsx`)  
**Tools:** TerraDraw + custom Walk curve / gate tools (`curveMath.ts`, `geometry.ts`)

### 5.1 Prepare

1. Choose **floor** (sets `floor_id` + `level`).  
2. Map centered on place `lng/lat` from studio context.  
3. Existing features for that floor load from `GET /admin/studio/features?floor_id=…`.

### 5.2 Draw

| Tool | Resulting GeoJSON |
|------|-------------------|
| Polygon | `Polygon` ring of `[lng, lat]` |
| Walk corridor (line) | `LineString` of `[lng, lat]` → `path-network` |
| Walk curve | Bézier anchors (Alt+drag handles) → tessellated `LineString` → `path-network` |
| Point / POI | `Point` `[lng, lat]` |
| Gate tool | Click near shop edge → snap → `Point` + `host_feature_id` |

MapLibre converts screen mouse position → **lng/lat** using the map projection. We never store “pixel x,y” in the database.

### 5.3 Finish drawing → `persistGeometry`

Studio builds a payload roughly like:

1. Read drawn GeoJSON `geometry` (already lng/lat).  
2. Infer `type` (Point → poi/gate, Line → path-network, Polygon → selected object type).  
3. Compute **`x`/`y`** = centroid or midpoint (**lng**, **lat**).  
4. Attach `floor_id`, `level`, optional `store_id`.  
5. Set `placement_status: "placed"`.  
6. For new shops, seed `metadata.logo = { lng: x, lat: y, size }`.  
7. **`POST /api/v1/admin/studio/features`**.

### 5.4 Server save

1. Validate (`FeatureRequest`).  
2. `FeaturePlacementService::apply`:
   - Point-like + x/y → ensure Point geometry `[x, y]`  
   - Derive `placed` if geometry exists  
   - Default `class` / `usecase` for paths & gates  
3. Insert/update `map_features`.  
4. Return GeoJSON Feature to Studio → reload layer.

### 5.5 Later edits

- Move / reshape → `PUT` with new `geometry` (+ updated `x`/`y`).  
- Link store / change type / `pair_code` → `PUT` properties.  
- Logo drag → `metadata.logo.{lng,lat,size,corners}` (still geographic).

---

## 6. How the draw is “saved in this location”

### Source of truth

| What | Saved where |
|------|-------------|
| Full shape (walls of the shop) | `map_features.geometry` (JSON GeoJSON) |
| Center / pin | `map_features.x` (lng), `map_features.y` (lat) |
| Which floor | `floor_id` + `level` |
| Catalog link | `store_id` |
| Gate ↔ shop | `properties_extra.host_feature_id` |
| Elevator A across floors | `properties_extra.pair_code` |
| Logo on roof | `metadata.logo` (+ flattened in API) |

### Not how we save

- ❌ Local CAD millimetres as the primary render path  
- ❌ Screen pixels  
- ❌ Only x,y without polygon for shops  

### Public read path

`GET /api/v1/features` → only `placement_status = placed` → MapLibre `setData` on source `main` → style layers filter by `type` + `level`.

---

## 7. Plan for operators / implementers

### Phase A — Floors & place

1. Create **Place** with accurate mall center (`location.{lat,lng}`).  
2. Create **Floors** with stable numeric `level` (e.g. base=`0`, 1st=`1`).  
3. (Optional) floor `anchors` / floorplan URL — reference only; not required for Studio drawing.

### Phase B — Catalog

1. Categories → Subcategories → Shops/stores (logos).  
2. Facilities catalog (icons) for `type = facilities` polygons.  
3. Map polygons link via `store_id` / `facility_id` so the visitor side menu and badges fill correctly.

### Phase C — Draw per floor (Studio)

For each floor:

1. Draw **path-network** corridors first (Walk corridor or Walk curve — Alt+drag handles, Enter to finish).  
2. Draw **shop / facilities / … polygons** (no intersecting unit footprints).  
3. Attach **gates** on corridors of each shop you want routable.  
4. Draw **elevator / escalator / stairs**; set the same **`pair_code`** upstairs/downstairs.  
5. Draw **dead-zone** polygons where visitors must not cut through.  
6. Link stores / facilities + logos; adjust logo corners if needed.

### Phase D — Verify visitor

1. Hard-refresh map → switch floors → confirm extrusions.  
2. Side menu: Category → Sub → Shop → flies to geometry.  
3. Directions across floors via Elevator / Escalator (available types only).

### Phase E — Quality rules

1. Always closed polygon rings; first = last coordinate.  
2. Never swap lat/lng in arrays.  
3. Keep corridor lines continuous for routing.  
4. Gates must sit on the host shop edge with `host_feature_id`.  
5. Only `placed` features appear on the public API.

---

## 8. Mental model cheat sheet

```text
Mouse on map
    → MapLibre projects to lng/lat
    → TerraDraw builds GeoJSON geometry in [lng, lat]
    → Studio also stores center as x=lng, y=lat
    → Laravel saves geometry JSON + x + y + floor/level
    → Public API returns the same GeoJSON
    → Visitor MapLibre redraws at those coordinates
```

**Drawing is geographic. Saving is GeoJSON + lng/lat center. Display is the same coordinates.**

---

## 9. Related docs & code

| Doc / file | Topic |
|------------|--------|
| [BACKEND-API.md](./BACKEND-API.md) | Exact HTTP responses |
| [CLIENT-MAP-FORMAT.md](./CLIENT-MAP-FORMAT.md) | Client GeoJSON rules |
| [WALKABLE-AREAS.md](./WALKABLE-AREAS.md) | Path-network corridors & directions |
| `backend/app/Services/FeaturePlacementService.php` | x/y ↔ Point sync |
| `backend/app/Models/MapFeature.php` | `toGeoJsonFeature()` |
| `admin/src/modules/studio/MapStudioPage.tsx` | Draw / save UX |
| `admin/src/modules/studio/geometry.ts` | Rings, gates |
| `src/lib/almazaStyle.ts` | How types are painted |
| `src/lib/routing.ts` | Paths, gates, pair_code |
