# Frontend & Admin guide

Everything **visitor frontend** (`src/`) and **admin SPA** (`admin/`) need to talk to the API, render the map, and edit geometry.

**Exact JSON field lists / DB schema:** [BACKEND-API.md](./BACKEND-API.md)  
**Product overview:** [FEATURE-MALL-MAP.md](./FEATURE-MALL-MAP.md)  
**Studio draw UX detail:** [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md)  
**Corridor routing:** [WALKABLE-AREAS.md](./WALKABLE-AREAS.md)

---

## 1. Apps & ports

| App | Folder | Port | Auth |
|-----|--------|------|------|
| Visitor map | `src/` | **5173** | None |
| Admin SPA | `admin/` | **5174** | `ADMIN_TOKEN` → `X-Admin-Token` + `Bearer` |
| Laravel API | `backend/` | **8000** | — |

Visitor Vite proxies `/api` → backend.  
Admin uses `VITE_API_BASE_URL` (or same-origin proxy) via `admin/src/config/axios.ts`.

```bash
cd backend && php artisan serve --host=127.0.0.1 --port=8000
npm run dev                 # visitor
cd admin && npm run dev     # admin
```

---

## 2. Coordinates (both apps)

| Concept | Meaning |
|---------|---------|
| **X** | Longitude (`x` field) |
| **Y** | Latitude (`y` field) |
| **Z** | Floor `level` (0 = ground, …) |
| GeoJSON | Always **`[lng, lat]`** |

- **`geometry`** = full shape (source of truth for drawing).  
- **`x` / `y`** = center / pin (also lng/lat).  
- Public map only shows `placement_status = placed` **and** non-null `geometry`.

---

## 3. Visitor frontend (`src/`)

### 3.1 Boot — what to fetch

`src/lib/loadData.ts` loads **four** public endpoints (no admin token):

| Call | Expect | Used for |
|------|--------|----------|
| `GET /api/v1/places` | `Place[]` | Use `places[0]`; center = `location.{lat,lng}` |
| `GET /api/v1/floors` | `Floor[]` | Floor switcher; sort by `level` |
| `GET /api/v1/categories` | nested categories | Side menu Category → Sub (no stores inline) |
| `GET /api/v1/features` | FeatureCollection | Map layers + routing + menu shops/facilities |

Types: `src/lib/types.ts`.

**No place → app cannot boot.**

### 3.2 Place / floor / category shapes (consume)

```ts
// Place
{ id, name, address?, location: { lat, lng }, metadata? }

// Floor
{ id, place_id, level, name, anchors?, metadata?, floorplan_image_url? }

// Category
{ id, name, slug?, sort_order?, subcategories: Subcategory[] }
// Subcategory: { id, category_id, name, slug?, sort_order? }
```

Full contract: BACKEND-API §5.2–§5.4.

### 3.3 Features — what to render & interact

Each feature: GeoJSON `Feature` with `geometry` + `properties` (null/empty keys often **omitted**).

| UI / behavior | Properties to use |
|---------------|-------------------|
| Extrude unit | `geometry`, `type`, `level`, `color` |
| Floor filter | `level` === active floor |
| Side menu shops | join via `store_id` / `subcategory_id` / `category_id` + names |
| Side menu facilities | `type === "facilities"` or `facility_id` / `facility_icon_url` |
| Labels | `title`, `store_name`, `facility_name`, `title_i18n` |
| Logos | `logo_url`, `logo_lng`, `logo_lat`, `logo_size`, `logo_corners` / `metadata.logo` |
| Facility badges | `facility_icon_url` or `logo_url` — `src/lib/facilityMarkers.ts` |
| Style layers | `src/lib/almazaStyle.ts` (by `type`) |
| Directions | `src/lib/routing.ts` |

**Directions need**

| Feature type | Role |
|--------------|------|
| `path-network` | Walk graph edges |
| `gate` | Shop door (`host_feature_id` → unit) |
| `elevator` / `escalator` / `stairs` | Floor change (`pair_code` both floors) |
| `dead-zone` | Obstacle — do not cut through |

Route UX: green/red markers = **unit centers**; blue line = **gate → corridor → gate**.

### 3.4 Visitor UI map (code)

| Area | Path |
|------|------|
| App shell / panels | `src/App.tsx` |
| MapLibre view | `src/components/MapView.tsx` |
| Side menu | `src/components/SideMenu.tsx` |
| Floor switcher | `src/components/FloorSwitcher.tsx` |
| Directions panel | `src/components/DirectionsPanel.tsx` |
| Load data | `src/lib/loadData.ts` |
| Filter / search | `src/lib/filterFeatures.ts` |
| Routing | `src/lib/routing.ts` |
| Style | `src/lib/almazaStyle.ts`, `src/lib/style.ts` |

### 3.5 Visitor checklist

- [ ] Proxy `/api` → `:8000`
- [ ] ≥1 place with `location`
- [ ] Floors with stable `level`
- [ ] Categories tree
- [ ] Placed features with WGS84 geometry
- [ ] Corridors + gates if directions required
- [ ] `pair_code` on level changers for multi-floor routes

---

## 4. Admin SPA (`admin/`)

### 4.1 Auth

| Step | API | Body / headers |
|------|-----|----------------|
| Login | `POST /api/v1/admin/login` | `{ "token": "…" }` → `{ ok, token }` |
| Store | `localStorage` (see `admin/src/config/auth.ts`) | |
| Every request | Axios interceptor | `X-Admin-Token` + `Authorization: Bearer …` |
| 401 | Clear token → `/login` | |

Not email/password. Env: `ADMIN_TOKEN` on backend.

### 4.2 Response unwrap

`admin/src/api/client.ts`:

| Call | Envelope | Client gets |
|------|----------|-------------|
| List | `{ data: T[], meta?, links? }` | Keep body; pages use `data` / `rowsOf` |
| Get / create / update | `{ data: T }` | `data.data ?? data` |
| Delete / seed | `{ ok: true }` (+ seed `output`) | |
| Options | `{ data: T[] }` | Unwrapped array |

Multipart updates (logo/icon): `POST` + `_method=PUT` (PHP file upload quirk).

### 4.3 Screens → APIs

| UI route | API resource / notes |
|----------|----------------------|
| `/login` | `POST /admin/login` |
| `/` Dashboard | `GET /admin/dashboard`, `POST /admin/seed` |
| `/places` | `places` CRUD + options |
| `/floors` | `floors` + `places/options` |
| `/categories` | `categories` |
| `/subcategories` | `subcategories` + category options |
| `/shops` | `stores` (+ multipart `logo`) — UI path shops, API path **stores** |
| `/facilities` | `facilities` (+ multipart `icon`) |
| `/features` | `features` + `features/meta` |
| `/studio` | Studio APIs below |

Exact Resource fields: BACKEND-API §6.

### 4.4 Map Studio — edit the map

| Step | Call |
|------|------|
| Boot | `GET /api/v1/admin/studio/context` |
| Load floor | `GET /api/v1/admin/studio/features?floor_id=&placed_only=1` |
| Create | `POST /api/v1/admin/studio/features` |
| Update | `PUT /api/v1/admin/studio/features/{id}` |
| Delete | `DELETE /api/v1/admin/studio/features/{id}` |

**Context (bare object):** `place` (incl. `lng`/`lat` + `location`), `floors`, `stores[]` (`logo_url`), `facilities[]` (`icon_url`).

**Save body (essentials):**

```json
{
  "type": "shop",
  "floor_id": "…",
  "level": 0,
  "geometry": { "type": "Polygon", "coordinates": [[[lng, lat], …]] },
  "x": 31.3651,
  "y": 30.0816,
  "store_id": null,
  "facility_id": null,
  "metadata": {},
  "properties_extra": {}
}
```

| Link | Field |
|------|--------|
| Shop catalog | `store_id` |
| Facility catalog | `facility_id` |
| Gate → unit | `properties_extra.host_feature_id` |
| Floor changer pair | `properties_extra.pair_code` |

Response create/update = **one GeoJSON Feature** (same property bag as public).  
Studio returns **no** `{ data }` wrapper (unlike admin CRUD lists).

Code: `admin/src/modules/studio/*` (especially `api.ts`, `MapStudioPage.tsx`).

### 4.5 Admin checklist

- [ ] `ADMIN_TOKEN` matches login
- [ ] CORS / `VITE_API_BASE_URL` reaches `:8000`
- [ ] `php artisan storage:link` for logos/icons
- [ ] Place + floors before Studio
- [ ] Catalog shops/facilities before linking on map
- [ ] Draw corridors near gates for directions
- [ ] Same `pair_code` on escalator/elevator/stairs both floors
- [ ] Do **not** seed a populated Studio DB (`POST /admin/seed`)

---

## 5. Shared feature types (both apps)

| `type` | Geometry | Visitor | Admin Studio |
|--------|----------|---------|--------------|
| `shop` (+ dining/…) | Polygon | Extrusion + menu | Draw unit, link `store_id` |
| `facilities` | Polygon | Badge + Facilities menu | Link `facility_id` |
| `path-network` | LineString | Routing graph | Walk corridor tool |
| `gate` | Point | Routing door | Snap to unit edge |
| `elevator` / `escalator` / `stairs` | Polygon | Icons + floor change | Set `pair_code` |
| `dead-zone` | Polygon | Blocks routes | Draw obstacle |
| `poi` | Point | Pin | Point tool |

---

## 6. End-to-end data flow

```text
Admin CRUD catalog (shops, facilities, floors)
        ↓
Map Studio draws geometry → POST/PUT /admin/studio/features
        ↓
SQLite map_features (geometry, x, y, level, links)
        ↓
Visitor GET /api/v1/places|floors|categories|features
        ↓
MapLibre style + SideMenu + routing.ts
```

---

## 7. Quick “what do I implement?” 

### New visitor feature consuming the map
1. Use `loadAppData()` (or same four GETs).  
2. Filter by `properties.level`.  
3. Read props from §3.3 — do not assume every key is always present.  
4. For directions, call `computeRoute` in `routing.ts` with From/To features.

### New admin CRUD page
1. Follow `client.ts` list/get/create/update/delete.  
2. Match Resource fields in BACKEND-API §6.  
3. Use `/options` for selects.

### New Studio object type
1. Allow type in backend `FeatureService::featureTypes` + Studio UI.  
2. Save via Studio POST/PUT with `geometry` + `level`.  
3. Add visitor style layer if it must paint differently.

---

## 8. Related docs

| Doc | Use when |
|-----|----------|
| [BACKEND-API.md](./BACKEND-API.md) | Exact request/response JSON, DB columns, §5.6 render, §7.0 edit sequence |
| [FEATURE-MALL-MAP.md](./FEATURE-MALL-MAP.md) | Product story for stakeholders |
| [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md) | Studio tools, gates, logos, persist steps |
| [WALKABLE-AREAS.md](./WALKABLE-AREAS.md) | Corridor authoring tips |
| [MAP-ADMIN-RUNBOOK.md](./MAP-ADMIN-RUNBOOK.md) | Local run + day-to-day ops |
| [CLIENT-MAP-FORMAT.md](./CLIENT-MAP-FORMAT.md) | Partner GeoJSON hand-off format |
