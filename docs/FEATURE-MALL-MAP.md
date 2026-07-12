# Feature: Mall Map & Wayfinding Backend

Interactive indoor mall map (MapLibre) with a Laravel admin/API for authoring places, floors, amenities, and map geometry. Clients can supply **AutoCAD DXF** (typical engineering source) or portable **GeoJSON/CSV**.

## Summary

Visitors browse floors, search stores/facilities, and get A→B walking routes. Admins manage spatial data and categories without redeploying static JSON.

## Stack

| Layer | Tech |
|-------|------|
| Map UI | Vite + React + MapLibre GL |
| API / Admin | Laravel (PHP), SQLite locally |
| Auth (temp) | `ADMIN_TOKEN` env |

## Capabilities

### Public map
- Floor switcher, search, category layers
- POI detail + directions (path-network routing)
- Data loaded from `GET /api/v1/places|floors|amenities|features`

### Admin (`/admin`)
- Amenities CRUD + icon upload
- Floors CRUD (level, anchors)
- Features CRUD (GeoJSON geometry + properties)
- **Import GeoJSON/CSV** (recommended portable format)
- **DXF import** (AutoCAD export → layer mapping → georeference)
- Seed from `public/data` Almaza snapshot

## Data formats

| Format | Who | Notes |
|--------|-----|--------|
| **DXF** | Mall CAD / engineering | Export ASCII DXF from AutoCAD; georeference required |
| **GeoJSON** | Any client / GIS (QGIS, geojson.io) | WGS84 `[lng, lat]`; preferred portable format |
| **CSV** | Excel users | POI points: title, type, level, lng, lat |

See [CLIENT-MAP-FORMAT.md](CLIENT-MAP-FORMAT.md) and [MAP-ADMIN-RUNBOOK.md](MAP-ADMIN-RUNBOOK.md).

## Run

```bash
# API
cd backend && php artisan serve --host=127.0.0.1 --port=8000

# Map
npm run dev
```

- Map: http://localhost:5173 (proxies `/api` → Laravel)
- Admin: http://127.0.0.1:8000/admin (token in `backend/.env`)

```bash
cd backend
php artisan migrate
php artisan storage:link
php artisan map:seed-from-static
```

## Architecture

```
AutoCAD ──DXF──► Admin import ──► SQLite
QGIS/geojson.io ─GeoJSON──────► Admin import ──► SQLite
                                      │
Map (Vite) ◄──── GET /api/v1/* ───────┘
```

Shops are 2D polygons extruded in the browser (`fill-extrusion`), not 3D CAD models.

## Out of scope (for now)
- Live GPS / beacons
- Production auth roles
- Native DWG (convert to DXF first)
