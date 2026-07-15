# Backend specification (rebuild guide)

This document is the **source of truth** for rebuilding the Almaza indoor-map backend from scratch.  
It covers **database tables**, **relations**, **enums / conventions**, **exact HTTP response shapes**, **what the visitor needs to render the map**, and **how Map Studio edits geometry via the API**:

| App | Code | APIs |
|-----|------|------|
| Visitor map | `src/lib/loadData.ts`, `src/lib/types.ts` | Public `GET /api/v1/{places,floors,categories,features}` — see **§5.6** |
| Admin SPA (CRUD pages) | `admin/src/api/client.ts`, `admin/src/pages/*` | Paginated Resources under `/api/v1/admin/*` |
| Map Studio | `admin/src/modules/studio/api.ts` | Studio context + GeoJSON feature CRUD — see **§7.0** |

**Rebuild rule:** keep response **field names and nesting** stable — both frontends type against these shapes.

Local backend base URL: `http://localhost:8000`  
Visitor Vite proxies `/api` → backend. Admin speaks to `/api/v1/admin/*`.

Related: [FEATURE-MALL-MAP.md](./FEATURE-MALL-MAP.md) (product overview + X/Y/Z), [FRONTEND-AND-ADMIN.md](./FRONTEND-AND-ADMIN.md) (visitor + admin FE guide), [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md) (Studio draw UX detail), [CLIENT-MAP-FORMAT.md](./CLIENT-MAP-FORMAT.md), [WALKABLE-AREAS.md](./WALKABLE-AREAS.md) (corridor-only routing).

---

## 0. Domain overview

One **place** (mall) has many **floors**. Each floor has many **map features** (shops, paths, gates, …).

Catalog hierarchy for shops on the visitor side menu:

```text
Category → Subcategory → Store
                              ↑
                     map_features.store_id (optional)
```

Facilities (toilets, ATM, …) are a separate catalog:

```text
Facility
    ↑
map_features.facility_id  (type = facilities)
```

### ER diagram (logical)

```mermaid
erDiagram
  places ||--o{ floors : has
  floors ||--o{ map_features : hosts
  stores ||--o{ map_features : "optional brand"
  facilities ||--o{ map_features : "optional facility"
  categories ||--o{ subcategories : has
  subcategories ||--o{ stores : groups
  groups ||--o{ stores : "legacy optional"
  floors ||--o{ dxf_imports : "optional import"

  places {
    uuid id PK
    string name
    string address
    float lat
    float lng
    json metadata
  }

  floors {
    uuid id PK
    uuid place_id FK
    float level
    string name
  }

  map_features {
    string id PK
    string type
    float level
    uuid floor_id FK
    string store_id FK
    string facility_id FK
    string placement_status
    float x
    float y
    json geometry
    json metadata
    json properties_extra
  }

  categories {
    string id PK
    string name
    string slug
  }

  subcategories {
    string id PK
    string category_id FK
    string name
    string slug
  }

  stores {
    string id PK
    string subcategory_id FK
    string group_id FK
    string name
    string logo_path
  }

  facilities {
    string id PK
    string name
    string slug
    string icon_path
  }
```

---

## 1. Auth

| Consumer | Routes | Auth |
|----------|--------|------|
| Public map | `GET /api/v1/places\|floors\|categories\|features` | **None** |
| Admin + Studio | `/api/v1/admin/*` | Token (see below) |

### Admin token

- Env: `ADMIN_TOKEN` (config key `map.admin_token`, default historically `almaza-admin-temp`).
- Send as header: `X-Admin-Token: <token>`  
  **or** `Authorization: Bearer <token>`  
  **or** query/body `token` (discouraged).
- Login: `POST /api/v1/admin/login` with `{ "token": "…" }` → `{ "ok": true, "token": "…" }` (401: `{ "message": "Invalid admin token" }`).
- SPA stores token and attaches `X-Admin-Token` + `Bearer` on each request.
- Middleware unauthorized JSON: `{ "message": "Unauthorized" }` status **401**.
- Exact envelopes for login / me / dashboard: §6.1.

---

## 2. Identifiers & conventions

| Rule | Detail |
|------|--------|
| Primary keys | **UUID strings** on domain tables (`places`, `floors`, `stores`, `categories`, …). `map_features.id` is a string PK (UUID or opaque seed id). |
| Timestamps | `created_at`, `updated_at` on all domain tables (Laravel). |
| Geometry CRS | **WGS84**. GeoJSON coordinates are always **`[longitude, latitude]`**. |
| DB `x` / `y` | Shortcuts for feature center: **`x = lng`, `y = lat`**. Not CAD mm. |
| Floor stacking | Numeric `floors.level` and `map_features.level` must match for visitor floor filter (e.g. `0` = ground). |
| Public features | Only rows with `placement_status = 'placed'` **and** non-null `geometry`. |
| Soft delete | **Not used** on map domain tables today. |

---

## 3. Database tables (authoritative)

Rebuild these tables. Column types match Laravel migrations presently in `backend/database/migrations`.

### 3.1 `places`

Mall / campus root. Visitor map centers on the **first** place's `lng`/`lat` (Studio context does the same).

| Column | Type | Null | Notes |
|--------|------|------|-------|
| `id` | UUID PK | no | |
| `name` | string | no | e.g. `City Centre Almaza` |
| `address` | string | yes | |
| `lat` | double | no | WGS84 latitude |
| `lng` | double | no | WGS84 longitude |
| `metadata` | JSON | yes | freeform (hours, phone, …) |
| `created_at` / `updated_at` | timestamps | | |

**Relations**

- `places` 1 → N `floors` (`floors.place_id`, **cascade on delete**)

**Public JSON** (`Place::toApiArray`):

```json
{
  "id": "uuid",
  "name": "City Centre Almaza",
  "address": "…",
  "location": { "lat": 30.0815, "lng": 31.365 },
  "metadata": {}
}
```

Admin PlaceResource returns **the same shape** (`Place::toApiArray`) — no extra flat `lat`/`lng` on CRUD responses.

---

### 3.2 `floors`

| Column | Type | Null | Notes |
|--------|------|------|-------|
| `id` | UUID PK | no | |
| `place_id` | UUID FK → `places.id` | no | **cascadeOnDelete** |
| `level` | double | no | Z index; unique per place strongly recommended |
| `name` | string | no | UI label (`base`, `1st`, …) |
| `floorplan_image_url` | string | yes | optional trace image URL |
| `anchors` | JSON | yes | optional georeference anchors `[{lat,lng},…]` |
| `metadata` | JSON | yes | |
| timestamps | | | |

**Relations**

- N → 1 `places`
- 1 → N `map_features` (`floor_id`, **nullOnDelete**)
- 1 → N `dxf_imports` (optional)

**Public JSON**: `id`, `place_id`, `level`, `name`, `floorplan_image_url`, `anchors`, `metadata`.  
Order public list by **`level` DESC**.

---

### 3.3 `categories` / `subcategories` / `stores`

Visitor side menu: **Category → Subcategory → Shops (stores)**.

#### `categories`

| Column | Type | Notes |
|--------|------|-------|
| `id` | string PK (UUID) | |
| `name` | string | |
| `slug` | string **unique** | |
| `sort_order` | unsigned int, default `0` | |
| timestamps | | |

#### `subcategories`

| Column | Type | Notes |
|--------|------|-------|
| `id` | string PK | |
| `category_id` | string FK → `categories.id` | **cascadeOnDelete** |
| `name` | string | |
| `slug` | string | unique per category `(category_id, slug)` |
| `sort_order` | unsigned int, default `0` | |
| timestamps | | |

#### `stores` (shops)

| Column | Type | Notes |
|--------|------|-------|
| `id` | string PK | |
| `group_id` | string FK → `groups.id` | **nullable**, nullOnDelete — **legacy**; not accepted on admin write |
| `subcategory_id` | string FK → `subcategories.id` | **nullable**, nullOnDelete — **preferred link for menu** |
| `name` | string | |
| `title_i18n` | JSON | optional translations |
| `logo_path` | string | relative path under `storage/app/public` (URL `/storage/{logo_path}`) |
| `amenity_id` | string FK → `amenities.id` | nullable, legacy |
| timestamps | | |

**Relations**

- Store N → 1 Subcategory → 1 Category  
- Store 1 → N `map_features` via `store_id` (nullOnDelete)

---

### 3.4 `facilities`

Standalone catalog of amenity/facility brands (icon + name). Map polygons of `type = facilities` link via `map_features.facility_id`.

| Column | Type | Notes |
|--------|------|-------|
| `id` | string PK | |
| `name` | string | |
| `slug` | string **unique** | |
| `icon_path` | string | nullable; public URL `/storage/{icon_path}` |
| `sort_order` | unsigned int, default `0` | |
| `description` | text | nullable |
| timestamps | | |

---

### 3.5 `map_features` (core)

One map object: shop polygon, corridor line, gate, elevator footprint, dead zone, etc.

| Column | Type | Null | Notes |
|--------|------|------|-------|
| `id` | string PK | no | UUID recommended |
| `type` | string | yes | indexed — see §4 Feature types |
| `class` | string | yes | routing helpers: `path`, `gate`, … |
| `level` | double | yes | indexed — should match floor's `level` |
| `floor_id` | UUID FK → `floors.id` | yes | **nullOnDelete** |
| `store_id` | string FK → `stores.id` | yes | **nullOnDelete** |
| `facility_id` | string FK → `facilities.id` | yes | **nullOnDelete** |
| `title` | string | yes | display name override |
| `title_i18n` | JSON | yes | |
| `amenity_id` | string | yes | legacy index |
| `usecase` | string | yes | e.g. `routing` for paths/gates |
| `visibility` | string | yes | unused by current visitor except passthrough |
| `placement_status` | string | no | default `'unplaced'`; public needs **`placed`** |
| `x` | double | yes | center **longitude** |
| `y` | double | yes | center **latitude** |
| `geometry` | JSON | yes | GeoJSON geometry object — **source of truth for drawing** |
| `cad_geometry` | JSON | yes | optional CAD/local coords (imports only) |
| `metadata` | JSON | yes | e.g. logo placement `{ "logo": { "lng", "lat", "size", "corners" } }` |
| `properties_extra` | JSON | yes | merged into API props (`pair_code`, `host_feature_id`, …) |
| timestamps | | | |

**Scope `placed`**: `placement_status = 'placed' AND geometry IS NOT NULL`.

**Important projection** (`MapFeature::toGeoJsonFeature`):

- Output GeoJSON Feature with `geometry` + `properties`.
- Enrich from store / facility: names, category ids, `logo_url` / `facility_icon_url`.
- Default colors: elevators/escalators/stairs `#64748B`, dead-zone `#0A0A0A`, else `#00C1D5`.
- `properties_extra` keys are merged in; core properties overwrite collisions.

#### `metadata.logo` shape (shops / facilities with icons)

```json
{
  "logo": {
    "lng": 31.3651,
    "lat": 30.0816,
    "size": 0.45,
    "corners": [
      [lng, lat],
      [lng, lat],
      [lng, lat],
      [lng, lat]
    ]
  }
}
```

- `corners`: optional 4×`[lng,lat]` TL→TR→BR→BL georeferenced quad.  
- If missing, visitor/studio derive a square from `lng`/`lat`/`size`.

#### `properties_extra` conventions

| Key | Used when | Meaning |
|-----|-----------|---------|
| `pair_code` | `elevator` / `escalator` / `stairs` | Same string on both floors → linked shaft for routing |
| `host_feature_id` | `gate` | Parent shop/unit feature id (entrance belongs to that polygon) |

---

### 3.6 Legacy / optional tables

Keep if you need DXF import or old seeds; otherwise safe to omit from a clean rebuild **if** APIs do not expose them.

#### `groups` (legacy shop grouping)

| Column | Notes |
|--------|-------|
| `id` UUID PK | |
| `name`, `slug` unique, `sort_order` | |
| `color` string(7) default `#00C1D5` | |
| `is_elevator`, `is_stairs`, `is_escalator` bool | **Deprecated for map styling** — map `type` on features wins |

Stores may still reference `group_id` (nullable). New catalog path uses categories/subcategories.

#### `amenities`

| Column | Notes |
|--------|-------|
| `id` string PK, `title`, `icon_path` | Legacy amenity catalog; largely replaced by `facilities` |

#### `dxf_imports`

| Column | Notes |
|--------|-------|
| bigint PK | |
| `filename`, `stored_path` | uploaded file |
| `floor_id` FK nullable | |
| `level`, `layer_mapping`, `georeference`, `preview` JSON | |
| `status` default `uploaded` | |
| `features_created`, `error_message` | |

Not required for visitor map or current React Map Studio.

---

## 4. Feature types

Object **type** = map role (Studio "Object type"), **not** catalog category.

| `type` | Geometry | Visitor / routing notes |
|--------|----------|-------------------------|
| `shop` | Polygon | Unit extrusion; link `store_id` for name/logo/menu |
| `facilities` | Polygon | Link `facility_id`; circular facility badge on visitor |
| `dead-zone` | Polygon | Not walkable — blocks routing through zone |
| `path-network` | LineString | Corridor centerline; set `class=path`, `usecase=routing` |
| `gate` | Point | Entrance; `properties_extra.host_feature_id`; `class=gate` |
| `elevator` | Polygon | Grey extrusion + icon; use `pair_code` across floors |
| `escalator` | Polygon | Stepped mesh + icon; `pair_code` |
| `stairs` | Polygon | Stepped mesh + icon; `pair_code` |
| `poi` | Point | Generic pin |
| `floor` | Polygon | Rare / footprint |
| Legacy | Polygon | `dining`, `entertainment`, `shop-booth`, … still accepted |

Studio / `FeatureService::featureTypes()` allows the list above plus parking legacy tags.

### Geometry rules (critical)

1. CRS: **WGS84**  
2. GeoJSON coordinate order: **`[lng, lat]`** (MapLibre) — never `[lat, lng]`  
3. Polygons: closed rings (first point = last)  
4. Public API must only return **placed** features  

### Routing dependencies (visitor)

Directions use **path-network corridors + gates** only (no free-space walkable mesh).  
`dead-zone` polygons must be treated as hard obstacles when building the route graph.  
See [WALKABLE-AREAS.md](./WALKABLE-AREAS.md).

---

## 5. Public API (visitor map)

Base: `/api/v1` — **no auth**.  
Routes registered in `backend/routes/web.php` (`MapDataController`).  
Loader: `src/lib/loadData.ts` → types in `src/lib/types.ts`.

**No Resource wrapper** — raw JSON arrays / FeatureCollection.

### 5.1 Routes

| Method | Path | Returns |
|--------|------|---------|
| GET | `/api/v1/places` | `Place[]` |
| GET | `/api/v1/floors` | `Floor[]` (level DESC) |
| GET | `/api/v1/categories` | nested category tree |
| GET | `/api/v1/features` | GeoJSON FeatureCollection (placed only) |

---

### 5.2 `GET /api/v1/places` — visitor `Place[]`

From `Place::toApiArray()`:

```json
[
  {
    "id": "uuid",
    "name": "City Centre Almaza",
    "address": "…",
    "location": { "lat": 30.0815, "lng": 31.365 },
    "metadata": {}
  }
]
```

| Field | Type | Frontend use |
|-------|------|--------------|
| `id` | string | |
| `name` | string | |
| `address` | string \| null | |
| `location.lat` / `location.lng` | number | Map center (`places[0]`) |
| `metadata` | object \| null | |

Same fields on admin `GET /api/v1/admin/places` (PlaceResource → `toApiArray`). No top-level `lat`/`lng` on this contract.

---

### 5.3 `GET /api/v1/floors` — visitor `Floor[]`

From `Floor::toApiArray()` (ordered `level` DESC):

```json
[
  {
    "id": "uuid",
    "place_id": "uuid",
    "level": 0,
    "name": "base",
    "floorplan_image_url": "",
    "anchors": null,
    "metadata": null
  }
]
```

| Field | Type | Notes |
|-------|------|--------|
| `id` | string | |
| `place_id` | string | |
| `level` | number | Floor switcher / feature filter |
| `name` | string | UI label |
| `floorplan_image_url` | string | Null in DB → **`""`** |
| `anchors` | array \| null | |
| `metadata` | object \| null | |

Visitor types: `id`, `place_id`, `level`, `name`, `anchors?`, `metadata?`.

---

### 5.4 `GET /api/v1/categories` — nested tree (no stores)

```json
[
  {
    "id": "uuid",
    "name": "Shop",
    "slug": "Shop",
    "sort_order": 1,
    "subcategories": [
      {
        "id": "uuid",
        "category_id": "uuid",
        "name": "Fashion - Men",
        "slug": "fashion-men",
        "sort_order": 0
      }
    ]
  }
]
```

Stores are **not** inlined. Visitor joins shops via feature properties (`store_id`, `subcategory_id`, `category_id`, names).

---

### 5.5 `GET /api/v1/features` — FeatureCollection

Only rows with `placement_status = 'placed'` **and** non-null `geometry`.  
Each feature = `MapFeature::toGeoJsonFeature()` (same as Studio).

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "id": "feature-uuid",
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[31.365, 30.0815], [31.3652, 30.0815], [31.3652, 30.0817], [31.365, 30.0817], [31.365, 30.0815]]]
      },
      "properties": {
        "id": "feature-uuid",
        "type": "shop",
        "level": 0,
        "floor_id": "floor-uuid",
        "store_id": "store-uuid",
        "store_name": "Nike",
        "subcategory_id": "uuid",
        "category_id": "uuid",
        "subcategory_name": "Fashion - Men",
        "category_name": "Shop",
        "title": "Nike",
        "color": "#00C1D5",
        "x": 31.3651,
        "y": 30.0816,
        "placement_status": "placed",
        "logo_url": "/storage/stores/….png",
        "logo_lng": 31.3651,
        "logo_lat": 30.0816,
        "logo_size": 0.45,
        "metadata": {}
      }
    }
  ]
}
```

**Important:** `toGeoJsonFeature` runs `array_filter` that **drops `null` and `''`**. Sparse properties are normal — do not require every key on every feature.

#### Property keys (when present)

| Key | Source / notes |
|-----|----------------|
| `id` | Feature id |
| `type` | Default `"shop"` if empty |
| `class` | |
| `level` | float |
| `floor_id` | |
| `store_id` / `store_name` | |
| `facility_id` / `facility_name` / `facility_icon_url` | `/storage/…` relative |
| `subcategory_id` / `category_id` | via store |
| `subcategory_name` / `category_name` | |
| `color` | `#64748B` elevator/escalator/stairs; `#0A0A0A` dead-zone; else `#00C1D5` |
| `title` | title \|\| store.name \|\| facility.name |
| `title_i18n` | |
| `usecase` / `visibility` / `placement_status` | |
| `x`, `y` | Center **lng / lat** |
| `is_elevator` / `is_stairs` / `is_escalator` | Only when true |
| `logo_url` | Store logo, else facility icon |
| `logo_lng` / `logo_lat` / `logo_size` / `logo_corners` | From `metadata.logo` or x/y / `0.45` |
| `metadata` | Full object |
| *(from `properties_extra`)* | e.g. `pair_code`, `host_feature_id` — merged under core keys |

#### Properties visitor UI / routing rely on

| Property | Purpose |
|----------|---------|
| `id`, `type`, `level` | Select, floor filter, style |
| `title` / `store_name` / `facility_name` / `title_i18n` | Labels, search, menu |
| `floor_id` | Floor bind |
| `store_id`, `subcategory_id`, `category_id` | Side menu hierarchy |
| `facility_id`, `facility_icon_url` | Facility badges |
| `color` | Extrusion color |
| `x`, `y` | Center |
| `logo_*` / `metadata.logo` | Shop logo quads |
| `pair_code` | Cross-floor changers |
| `host_feature_id` | Gate → unit |
| `class`, `usecase` | Routing (path / gate) |

---

### 5.6 What the visitor needs to **render** the map

Loader: `src/lib/loadData.ts` — four parallel GETs, no static FeatureCollection fallback.

| Must return | Used for |
|-------------|----------|
| `GET /places` → ≥1 place with `location.{lat,lng}` | Map center / jumpTo |
| `GET /floors` → `id`, `level`, `name` (+ optional anchors) | Floor switcher; filter features by `level` |
| `GET /categories` → nested `subcategories` | Side menu Category → Sub |
| `GET /features` → placed FeatureCollection | Extrusions, logos, facilities, corridors, routing |

**Render / interaction keys on each feature** (`properties` — sparse OK):

| Need | Keys |
|------|------|
| Draw unit | `geometry`, `type`, `level`, `color` |
| Floor filter | `level` (== active floor) |
| Shop label / menu | `title` / `store_name`, `store_id`, `subcategory_id`, `category_id` (+ names) |
| Logo on roof | `logo_url`, `logo_lng`, `logo_lat`, `logo_size`, optional `logo_corners` / `metadata.logo` |
| Facility badge | `facility_id`, `facility_icon_url` (or `logo_url`) |
| Directions | `path-network` lines + `gate` points (`host_feature_id`); changers + `pair_code` |
| Block shortcuts | `type: dead-zone` polygons |

**Not required from the public API for first paint:** admin Resources, Studio context, seed, overlay.

**Catalog shops are not inlined in `/categories`.** The menu joins stores via feature `store_id` / subcategory / category props on the FeatureCollection.

**Minimum happy path to see a 3D unit**

1. Place with center.  
2. Floor with `level` (e.g. `0`).  
3. Category + subcategory + store (optional for extrusion; needed for side-menu shop entry).  
4. Placed feature: `type: shop`, matching `level`, closed WGS84 Polygon `geometry`, optional `store_id` + logo metadata.

---

## 6. Admin API (CRUD SPA)

Base: `/api/v1/admin` — **token auth** (§1).  
Routes: `backend/routes/api.php`.  
Client: `admin/src/api/client.ts` (axios).

### 6.0 How the admin client unwraps responses

```ts
// listResource — keeps full body (data + meta)
const { data } = await api.get(...)
return data as Paginated<T> | { data: T[] }

// get / create / update — unwrap Resource
return (data.data ?? data) as T
```

List pages use `rowsOf(data)` → `data.data` array.  
Forms use unwrapped single Resource.

#### Pagination envelope (index)

```json
{
  "data": [ /* Resource objects */ ],
  "links": {
    "first": "http://localhost:8000/api/v1/admin/places?page=1",
    "last": "…",
    "prev": null,
    "next": null
  },
  "meta": {
    "current_page": 1,
    "from": 1,
    "last_page": 1,
    "path": "…",
    "per_page": 30,
    "to": 1,
    "total": 1
  }
}
```

| Resource | Default `per_page` |
|----------|-------------------|
| places, floors | **30** |
| facilities, categories, subcategories, stores, features | **40** |

Override with `?per_page=`.

#### Single resource envelope (show / store / update)

```json
{ "data": { /* fields */ } }
```

#### Options (`GET …/options`)

```json
{ "data": [ /* same Resource fields, unpaginated */ ] }
```

#### Destroy

```json
{ "ok": true }
```

#### Validation **422**

```json
{
  "message": "The name field is required.",
  "errors": { "name": ["The name field is required."] }
}
```

---

### 6.1 Auth & dashboard

#### `POST /api/v1/admin/login`

Request:

```json
{ "token": "almaza-admin-temp" }
```

**200:**

```json
{ "ok": true, "token": "almaza-admin-temp" }
```

**401:**

```json
{ "message": "Invalid admin token" }
```

SPA stores token and sends both `X-Admin-Token` and `Authorization: Bearer …`.

#### `GET /api/v1/admin/me`

```json
{ "ok": true, "authenticated": true }
```

(SPA currently does **not** call `/me`; it treats a stored token as logged-in.)

#### `GET /api/v1/admin/dashboard`

```json
{
  "places": 1,
  "floors": 5,
  "facilities": 12,
  "stores": 40,
  "features": 1200
}
```

Dashboard page binds: `floors`, `stores`, `facilities`, `features` (and may ignore `places`).

#### `POST /api/v1/admin/seed`

Runs `map:seed-from-static`.

```json
{ "ok": true, "output": "<artisan stdout>" }
```

⚠️ See §12 — dangerous on populated DBs.

---

### 6.2 PlaceResource — `admin/src/pages/places.tsx`

**Same shape as public** (§3.1 / `Place::toApiArray`):

```json
{
  "id": "uuid",
  "name": "City Centre Almaza",
  "address": "…",
  "location": { "lat": 30.0815, "lng": 31.365 },
  "metadata": {}
}
```

| Method | Path | Notes |
|--------|------|--------|
| GET | `/places` | paginated `{ data: Place[] }` |
| GET | `/places/options` | `{ data: Place[] }` |
| POST | `/places` | **201** `{ data: … }` |
| GET/PUT/PATCH | `/places/{id}` | |
| DELETE | `/places/{id}` | **422** if floors still exist |

**Write body:**

```json
{
  "name": "City Centre Almaza",
  "address": "…",
  "location": { "lat": 30.0815, "lng": 31.365 },
  "metadata": {}
}
```

Also accepts top-level `lat` / `lng` instead of `location`. Optional `id` on POST only.

**UI binds:** list `name`, `address`, `location.lat`/`location.lng`; form writes `{ name, address, location, metadata }`.

---

### 6.3 FloorResource — `admin/src/pages/floors.tsx`

```json
{
  "id": "uuid",
  "place_id": "uuid",
  "level": 0,
  "name": "base",
  "floorplan_image_url": null,
  "anchors": null,
  "metadata": null,
  "place": { "id": "uuid", "name": "City Centre Almaza" }
}
```

`place` present when relation loaded (index/show/store typically load it).

**Write:**

```json
{
  "place_id": "uuid",
  "level": 0,
  "name": "base",
  "floorplan_image_url": null,
  "anchors": null,
  "metadata": null
}
```

CRUD + `GET /floors/options`.

---

### 6.4 CategoryResource — `admin/src/pages/categories.tsx`

```json
{
  "id": "uuid",
  "name": "Shop",
  "slug": "Shop",
  "sort_order": 1,
  "subcategories_count": 3
}
```

`subcategories_count` only when counted (`whenCounted`).

**Write:** `name*`, `slug?`, `sort_order?`.

---

### 6.5 SubcategoryResource — `admin/src/pages/subcategories.tsx`

```json
{
  "id": "uuid",
  "category_id": "uuid",
  "name": "Fashion - Men",
  "slug": "fashion-men",
  "sort_order": 0,
  "category": { "id": "uuid", "name": "Shop" }
}
```

Filter: `?category_id=` on index/options.  
**Write:** `category_id*`, `name*`, `slug?`, `sort_order?`.

---

### 6.6 StoreResource — `admin/src/pages/shops.tsx` (API path still `stores`)

```json
{
  "id": "uuid",
  "subcategory_id": "uuid",
  "name": "Nike",
  "title_i18n": null,
  "logo_path": "stores/….png",
  "logo_url": "http://localhost:8000/storage/stores/….png",
  "subcategory": {
    "id": "uuid",
    "name": "Fashion - Men",
    "category_id": "uuid",
    "category": { "id": "uuid", "name": "Shop" }
  }
}
```

**Write** (JSON or multipart): `subcategory_id*`, `name*`, `title_i18n?`, `logo?` (image).  
Logo stored at `stores/{uuid}.png`.  
**No `group_id` in StoreRequest** (legacy DB column may remain nullable).

For multipart updates, SPA posts FormData with `_method=PUT` (PHP does not populate files on real PUT).

---

### 6.7 FacilityResource — `admin/src/pages/facilities.tsx`

```json
{
  "id": "uuid",
  "name": "Toilets",
  "slug": "toilets",
  "sort_order": 0,
  "description": null,
  "icon_path": "facilities/….png",
  "icon_url": "http://localhost:8000/storage/facilities/….png"
}
```

**Write:** `name*`, `slug?`, `sort_order?`, `description?`, `icon?` (image â‰¤2MB) → `facilities/{uuid}.png`.

---

### 6.8 FeatureResource — `admin/src/pages/features.tsx`

```json
{
  "id": "uuid",
  "type": "shop",
  "class": null,
  "level": 0,
  "floor_id": "uuid",
  "store_id": "uuid",
  "title": "Nike",
  "title_i18n": null,
  "usecase": null,
  "visibility": null,
  "placement_status": "placed",
  "x": 31.3651,
  "y": 30.0816,
  "geometry": { "type": "Polygon", "coordinates": [[[…]]] },
  "cad_geometry": null,
  "metadata": {},
  "properties_extra": {},
  "store": {
    "id": "uuid",
    "name": "Nike",
    "group_id": null,
    "group_name": null
  }
}
```

**Note:** Admin `FeatureResource` does **not** expose `facility_id` (column + write + GeoJSON still have it). Facilities are linked mainly via Studio.

Optional nested `geojson` when `?as_geojson=1` → full `toGeoJsonFeature()`.

#### `GET /features/meta`

```json
{
  "types": [
    "shop", "shop-booth", "dining", "dining-booth", "entertainment",
    "anchor-shop", "anchor-entertainment", "facilities",
    "elevator", "escalator", "stairs", "poi", "gate", "floor",
    "path-network", "dead-zone",
    "parking_bays0", "parking_bays-1", "parking_bays05", "parking_bays15"
  ],
  "distinct_types": ["…from DB…"]
}
```

**Filters on index:** `type`, `level`, `placement_status`, `search`, `per_page`.

**Write body** — same as Studio (§7.3 / `FeatureRequest`), including `facility_id`.

**UI binds:** list `title`, `type`, `level`, `placement_status`; form `type`, `title`, `level`, `floor_id`, `store_id`, `placement_status`, `geometry` — no facility field.

---

### 6.9 Admin page → endpoint map

| Admin page | Endpoints |
|------------|-----------|
| Login | `POST /login` |
| Dashboard | `GET /dashboard`, `POST /seed` |
| Places | `places` resource + options |
| Floors | `floors` + `places/options` |
| Categories | `categories` |
| Subcategories | `subcategories` + `categories/options` |
| Shops (`/shops` UI) | `stores` API + subcategory/category options (+ multipart logo) |
| Facilities | `facilities` (+ multipart icon) |
| Features | `features` + `features/meta` + floors/stores filters |
| Map Studio (`/studio`) | §7 |

---

## 7. Map Studio API

Base: `/api/v1/admin/studio/*` (same Bearer / `X-Admin-Token`).  
Client + types: `admin/src/modules/studio/api.ts` (`StudioContext`).

Studio returns **bare JSON** (no `{ data }` wrapper) for context and GeoJSON.

### 7.0 How operators **edit** the map (API sequence)

UI: Admin → **Map Studio** (`/studio`). Detailed draw tools: [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md).

```text
1. Login          POST /admin/login  { token } → store Bearer / X-Admin-Token
2. Boot map       GET  /admin/studio/context
                  → place.lng/lat (or location) center + floors + store/facility dropdowns
3. Pick floor     (client) floor_id + level
4. Load layer     GET  /admin/studio/features?floor_id=&placed_only=1
                  → FeatureCollection for that floor
5. Draw / edit    TerraDraw on MapLibre → GeoJSON geometry in [lng, lat]
6. Persist new    POST /admin/studio/features
                  body: type, floor_id, level, geometry, x, y, store_id?, facility_id?,
                        metadata?, properties_extra?  → 201 GeoJSON Feature
7. Persist edit   PUT  /admin/studio/features/{id}  → 200 GeoJSON Feature
8. Delete         DELETE /admin/studio/features/{id} → { ok: true }
```

**Coordinate keys when saving**

| Field | Meaning |
|-------|---------|
| `geometry` | Full Polygon / LineString / Point — **source of truth** |
| `x`, `y` | Center / pin = **longitude**, **latitude** (same CRS as GeoJSON) |
| `level` | Floor Z index — must match `floors.level` |
| `floor_id` | Floor row UUID |
| `placement_status` | Auto `placed` when geometry present |

**Linking catalogs while editing**

| Object | Set on feature |
|--------|----------------|
| Shop brand / menu | `store_id` (from context `stores` or `GET /admin/stores`) |
| Facility | `facility_id` (from context `facilities`) |
| Gate → unit | `properties_extra.host_feature_id` |
| Escalator / elevator / stairs pair | `properties_extra.pair_code` (same string both floors) |

Catalog CRUD (name, logo, icon) stays on admin Resources (§6) — Studio only **links** ids onto geometry.

**After save:** visitor hard-refresh loads updated `GET /api/v1/features` (same `toGeoJsonFeature` properties).

---

### 7.1 `GET /studio/context`

```json
{
  "place": {
    "id": "uuid",
    "name": "City Centre Almaza",
    "address": "…",
    "location": { "lat": 30.0815, "lng": 31.365 },
    "metadata": {},
    "lng": 31.365,
    "lat": 30.0815
  },
  "floors": [
    { "id": "uuid", "level": 0, "name": "base", "anchors": null }
  ],
  "stores": [
    {
      "id": "uuid",
      "name": "Nike",
      "color": "#00C1D5",
      "logo_url": "/storage/stores/….png"
    }
  ],
  "facilities": [
    {
      "id": "uuid",
      "name": "Toilets",
      "icon_url": "/storage/facilities/….png"
    }
  ]
}
```

`place` includes the public `toApiArray` fields **plus** flat `lat`/`lng` for Studio map boot.  
If no place in DB: `place` = `{ "lng", "lat", "location" }` defaults only.

Store `logo_url` / facility `icon_url` are **relative** `/storage/…` here (admin StoreResource uses absolute `asset(...)`).

---

### 7.2 `GET /studio/features?floor_id=&level=&placed_only=`

```json
{
  "type": "FeatureCollection",
  "features": [ /* toGeoJsonFeature[] */ ]
}
```

- `floor_id`: features with that `floor_id` **OR** (null/empty `floor_id` AND same numeric floor `level`) — legacy support.  
- `level`: used when `floor_id` omitted.  
- SPA always sends `placed_only: 1`.

---

### 7.3 `POST /studio/features` → **201** GeoJSON Feature

### 7.4 `PUT /studio/features/{id}` → **200** GeoJSON Feature

**Request body** (`FeatureRequest`):

```json
{
  "type": "shop",
  "class": null,
  "level": 0,
  "floor_id": "floor-uuid",
  "store_id": "store-uuid-or-null",
  "facility_id": "facility-uuid-or-null",
  "title": "Nike",
  "title_i18n": null,
  "usecase": null,
  "visibility": null,
  "placement_status": "placed",
  "x": 31.3651,
  "y": 30.0816,
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[31.365, 30.0815], [31.3652, 30.0815], [31.3652, 30.0817], [31.365, 30.0817], [31.365, 30.0815]]]
  },
  "metadata": {
    "logo": { "lng": 31.3651, "lat": 30.0816, "size": 0.45 }
  },
  "properties_extra": {
    "pair_code": "E1",
    "host_feature_id": "shop-feature-uuid"
  }
}
```

Optional `id` on **POST** only.  
Response = one object from `toGeoJsonFeature()` (§5.5 property table).

**Server behaviors (`FeaturePlacementService` / `FeatureService`):**

- Generate UUID if `id` omitted on create.  
- Auto `placement_status = placed` when geometry present.  
- Defaults `class` / `usecase` for `path-network` / `gate`.  
- Point + x/y may synthesize Point geometry.

### 7.5 `DELETE /studio/features/{id}`

```json
{ "ok": true }
```

### 7.6 Overlay (API exists; SPA currently unused)

| Method | Path | Request | Response |
|--------|------|---------|----------|
| POST | `/studio/overlay` | multipart `image` (â‰¤20MB png/jpeg/webp/gif) | `{ "path", "url", "url_path" }` |
| DELETE | `/studio/overlay` | `path` body/query or session | `{ "ok": true }` |

Example upload response:

```json
{
  "path": "studio-overlays/….png",
  "url": "http://localhost:8000/storage/studio-overlays/….png",
  "url_path": "/storage/studio-overlays/….png"
}
```

---

## 8. Cascade / delete rules (summary)

| Parent deleted | Child behavior |
|----------------|----------------|
| `places` | `floors` **cascade** deleted |
| `floors` | `map_features.floor_id` → **NULL** |
| `stores` | `map_features.store_id` → **NULL** |
| `facilities` | `map_features.facility_id` → **NULL** |
| `categories` | `subcategories` cascade; stores' subcategory → NULL |
| Place with floors | Admin **blocks** place delete (**422**) until floors gone |

---

## 9. Storage & env

| Item | Value |
|------|-------|
| Uploads disk | `public` → `storage/app/public` |
| Public URL | `/storage/...` (`php artisan storage:link`) |
| Store logos | `stores/{uuid}.png` |
| Facility icons | `facilities/{uuid}.png` |
| Studio overlays | `studio-overlays/…` |
| Admin token | `ADMIN_TOKEN` → `config('map.admin_token')` |
| Static seed path | `MAP_STATIC_DATA_PATH` → repo `public/data` |
| Admin SPA URL | `ADMIN_URL` → `config('map.admin_url')` (default `http://localhost:5174`) |

---

## 10. Rebuild checklist

1. **Schema** — tables & FKs in §3 (skip legacy `groups`/`amenities`/`dxf_imports` only if you consciously drop them and null out FKs).  
2. **Auth** — admin token middleware + login `{ ok, token }`.  
3. **Public GETs** — places → floors → categories → features (FeatureCollection); shapes in §5.  
4. **Admin CRUD** — Resources match §6 field lists; options endpoints; multipart logo/icon.  
5. **Studio** — context + features CRUD returning GeoJSON (§7); overlay optional.  
6. **Placement rules** — `x`/`y` as lng/lat; placed only when geometry present; path/gate defaults.  
7. **Smoke test**  
   - Admin creates Place + Floor(s).  
   - Studio draws shop + corridor + gate → visitor sees extrusion + can route.  
   - Dead zone blocks shortcuts.  
   - Categories → Subcategories → Store → linked polygon appears in side menu.

### Minimum viable contract (another stack)

1. `GET /api/v1/places` — ≥1 place with `location.{lat,lng}`  
2. `GET /api/v1/floors` — numeric `level` + `name`  
3. `GET /api/v1/categories` — nested `subcategories`  
4. `GET /api/v1/features` — placed FeatureCollection, WGS84 `[lng,lat]`  
5. Admin auth via `X-Admin-Token`  
6. Studio context + Studio features CRUD with the body in §7.3  

---

## 11. Code map (current Laravel tree)

| Path | Role |
|------|------|
| `backend/routes/web.php` | Public `/api/v1/*` |
| `backend/routes/api.php` | `/api/v1/admin/*` |
| `backend/app/Http/Controllers/Api/MapDataController.php` | Public handlers |
| `backend/app/Http/Controllers/Api/Admin/*` | Admin + Studio |
| `backend/app/Http/Resources/Admin/*` | Admin response shapes |
| `backend/app/Models/*` | Eloquent + `toApiArray` / `toGeoJsonFeature` |
| `backend/app/Services/*` | PlaceService, FloorService, FeatureService, … |
| `backend/app/Http/Requests/Admin/*` | Validation |
| `backend/database/migrations/*` | Schema history |
| `src/lib/loadData.ts` / `src/lib/types.ts` | Visitor fetch + types |
| `admin/src/api/client.ts` | Admin unwrap helpers |
| `admin/src/pages/places.tsx` | Places CRUD UI |
| `admin/src/pages/shops.tsx` | Shops UI (API resource still `stores`) |
| `admin/src/pages/*` | Floors, categories, facilities, features, … |
| `admin/src/modules/studio/api.ts` | Studio fetches (`StudioContext`) |

---

## 12. Seed warning

`POST /api/v1/admin/seed` / Dashboard **Seed from static** runs `map:seed-from-static`, which **upserts** rows from `public/data/*.json` by fixed IDs.

- Safe on an empty DB.  
- Dangerous on a DB that already has Studio-drawn geometry — seed features overwrite/collide by id.  
- Prefer exporting the DB when you need a backup; do not re-seed a live authored map.

---

## 13. Frontend TypeScript targets (quick reference)

| Consumer | Expects |
|----------|---------|
| Visitor places | `Place[]` with `location.{lat,lng}` |
| Visitor floors | `Floor[]` with `level`, `name` |
| Visitor categories | `Category[]` + nested `subcategories` (no stores) |
| Visitor features | `{ type: 'FeatureCollection', features }` — sparse props OK |
| Admin lists | `{ data: T[], meta?, links? }` → pages use `data` |
| Admin one | `{ data: T }` → unwrap `data.data ?? data` |
| Admin delete / logout-style | `{ ok: true }` |
| Admin login | `{ ok: true, token: string }` |
| Admin me | `{ ok: true, authenticated: true }` |
| Admin dashboard | counts: `places`, `floors`, `facilities`, `stores`, `features` |
| Studio context | bare `StudioContext` §7.1 |
| Studio features GET | FeatureCollection |
| Studio POST/PUT | GeoJSON Feature |
| Studio DELETE | `{ ok: true }` |

---

## 14. Where to look (coverage map)

| Question | Section / doc |
|----------|----------------|
| Database tables & keys (`x`/`y`/`level`/`geometry`) | §2–§3 |
| Public API shapes (render the visitor map) | §5, especially **§5.6** |
| Admin CRUD shapes | §6 |
| How Studio edits / saves geometry (API flow) | **§7.0** + §7.1–§7.5 |
| Auth token | §1, §6.1 |
| **Visitor + Admin frontend guide (all FE needs)** | [FRONTEND-AND-ADMIN.md](./FRONTEND-AND-ADMIN.md) |
| Product story / X·Y·Z narrative | [FEATURE-MALL-MAP.md](./FEATURE-MALL-MAP.md) |
| Studio mouse → draw tools UX | [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md) |
| Corridor + Dijkstra behavior | [WALKABLE-AREAS.md](./WALKABLE-AREAS.md), `src/lib/routing.ts` |
