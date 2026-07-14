# Backend API — responses the map needs

This document describes what the **visitor map** and **admin Map Studio** expect from the Laravel backend today.

Base URL (local): `http://localhost:8000`  
Visitor Vite app proxies `/api` → backend.

---

## Auth

| Consumer | Auth |
|----------|------|
| Public map (`/api/v1/*` in `web.php`) | **None** |
| Admin + Studio (`/api/v1/admin/*`) | Header `X-Admin-Token: <ADMIN_TOKEN>` (or Bearer). Token from `backend/.env` → `ADMIN_TOKEN` |

---

## 1. Public API (visitor frontend)

Source: `backend/routes/web.php` → `MapDataController`.

The visitor app (`src/lib/loadData.ts`) loads these in parallel on boot.

### `GET /api/v1/places`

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

**Needed by map:** first place’s `location.lng` / `location.lat` for map center.

---

### `GET /api/v1/floors`

Ordered by level descending.

```json
[
  {
    "id": "uuid",
    "place_id": "uuid",
    "level": 1,
    "name": "1st",
    "floorplan_image_url": null,
    "anchors": [{ "lat": 30.08, "lng": 31.36 }],
    "metadata": null
  },
  {
    "id": "uuid",
    "place_id": "uuid",
    "level": 0,
    "name": "base",
    "anchors": null,
    "metadata": null
  }
]
```

**Needed by map:** `level` + `name` for floor switcher; filter features by `properties.level`.

---

### `GET /api/v1/categories`

Used by the side menu: **Category → Subcategory → Shops**.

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

---

### `GET /api/v1/features`

**Only placed features** (`placement_status = placed` and `geometry` not null).

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "id": "feature-uuid",
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [31.3650, 30.0815],
            [31.3652, 30.0815],
            [31.3652, 30.0817],
            [31.3650, 30.0817],
            [31.3650, 30.0815]
          ]
        ]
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
        "logo_url": "/storage/…",
        "logo_lng": 31.3651,
        "logo_lat": 30.0816,
        "logo_size": 0.45,
        "pair_code": null,
        "host_feature_id": null,
        "metadata": {}
      }
    }
  ]
}
```

#### Properties the frontend actually uses

| Property | Used for |
|----------|----------|
| `id`, `type`, `level` | Select, filter floor, style layers |
| `title` / `store_name` / `title_i18n` | Labels, search, side menu |
| `floor_id` | Floor bind |
| `store_id`, `subcategory_id`, `category_id` | Side menu hierarchy |
| `color` | Extrusion color |
| `x`, `y` | Convenience center (**lng**, **lat**) |
| `logo_*` / `metadata.logo` | Store logos on map |
| `pair_code` | Link elevator/escalator/stairs across floors |
| `host_feature_id` | Attach a **gate** to a shop polygon |
| `usecase`, `class` | Routing (`path-network`, `gate`, …) |

#### Geometry rules (critical)

- CRS: **WGS84**
- Coordinate order: **`[longitude, latitude]`** (GeoJSON / MapLibre), **not** `[lat, lng]`
- `Point` → POI / gate  
- `LineString` → corridor `path-network`  
- `Polygon` / `MultiPolygon` → shop, dining, elevator footprint, …

---

## 2. Admin / Studio API (authoring)

Source: `backend/routes/api.php` → `/api/v1/admin/*`.

### Studio endpoints (Map Studio)

| Method | Path | What you get / send |
|--------|------|---------------------|
| `GET` | `/studio/context` | Place center + floors + stores |
| `GET` | `/studio/features?floor_id=&level=&placed_only=1` | FeatureCollection for one floor |
| `POST` | `/studio/features` | Create feature (body below) → GeoJSON Feature `201` |
| `PUT` | `/studio/features/{id}` | Update → GeoJSON Feature |
| `DELETE` | `/studio/features/{id}` | `{ "ok": true }` |
| `POST` | `/studio/overlay` | Floor trace image upload |
| `DELETE` | `/studio/overlay` | Remove overlay |

#### `GET /studio/context` example

```json
{
  "place": { "id": "…", "name": "…", "lng": 31.365, "lat": 30.0815 },
  "floors": [{ "id": "…", "level": 0, "name": "base", "anchors": null }],
  "stores": [{ "id": "…", "name": "Nike", "logo_url": "/storage/…" }]
}
```

#### `POST /studio/features` body (what Studio sends)

```json
{
  "type": "shop",
  "level": 0,
  "floor_id": "floor-uuid",
  "store_id": "store-uuid-or-null",
  "title": "Nike",
  "placement_status": "placed",
  "x": 31.3651,
  "y": 30.0816,
  "geometry": {
    "type": "Polygon",
    "coordinates": [[[31.365, 30.0815], …, [31.365, 30.0815]]]
  },
  "class": null,
  "usecase": null,
  "metadata": {
    "logo": { "lng": 31.3651, "lat": 30.0816, "size": 0.45 }
  },
  "properties_extra": {
    "pair_code": "E1",
    "host_feature_id": "shop-feature-uuid"
  }
}
```

Server response = one GeoJSON Feature (`MapFeature::toGeoJsonFeature()`).

---

### Admin CRUD the map content depends on

| Resource | Why the map needs it |
|----------|----------------------|
| **Floors** | `level` + `name`; Studio floor select |
| **Categories / Subcategories** | Side menu tree |
| **Stores** | Names, logos, `subcategory_id` → category tree |
| **Features** | Geometry + type + floor + optional store |
| **Facilities** | Admin catalog (optional map type later) |

Typical CRUD list/detail responses use Laravel API Resources (`id`, names, FKs, timestamps). Features can also be returned as GeoJSON with `?as_geojson=1` when supported.

---

## 3. Minimal contract checklist (for another backend)

If you re-implement or mock the API, the visitor map will work if you provide:

1. `GET /places` — ≥1 place with `location.lng` / `location.lat`  
2. `GET /floors` — unique numeric `level` per floor  
3. `GET /categories` — nested `subcategories`  
4. `GET /features` — FeatureCollection, **only placed**, WGS84 `[lng, lat]`  

Catalog for shops = **Categories → Subcategories → Stores**.

And for Map Studio:

5. Admin auth via `X-Admin-Token`  
6. Studio context + features CRUD with the POST body shape above  

---

## 4. Related code

| File | Role |
|------|------|
| `backend/routes/web.php` | Public routes |
| `backend/routes/api.php` | Admin routes |
| `backend/app/Http/Controllers/Api/MapDataController.php` | Public handlers |
| `backend/app/Http/Controllers/Api/Admin/StudioController.php` | Studio handlers |
| `backend/app/Models/MapFeature.php` | GeoJSON projection |
| `src/lib/loadData.ts` | Visitor fetch |
| `admin/src/modules/studio/api.ts` | Studio fetch |

See also: [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md) for how drawing lands on those coordinates.
