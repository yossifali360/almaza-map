# Almaza Indoor Map

Local clone of [City Centre Almaza Map](https://maps.proximi.ae/almaza) using **MapLibre GL**, with a **Laravel** backend for map data, amenities CRUD, and AutoCAD **DXF** import.

## Run

```bash
cd C:\Users\Youssef\Desktop\almaza-map
npm install
npm run download-data   # optional: refresh static Almaza snapshot used for seeding

# Terminal 1 — API + admin
npm run dev:api

# Terminal 2 — map UI (proxies /api → :8000)
npm run dev
```

- Map: http://localhost:5173  
- Admin: http://127.0.0.1:8000/admin (token in `backend/.env` → `ADMIN_TOKEN`)

First-time backend setup:

```bash
cd backend
composer install
php artisan migrate
php artisan storage:link
php artisan map:seed-from-static
```

## Features

- Pitched indoor map with OSM dark base + Almaza floor raster tiles
- Floor switcher, search, categories, POI detail, A→B routing, find-my-car
- Admin: amenities / floors / features CRUD + DXF import wizard

## Data

- **Runtime:** Laravel API `/api/v1/*` (seeded from `public/data` or authored in admin)
- **Static seed source:** `public/data/places.json`, `floors.json`, `amenities.json`, `features.geojson`
- **Authoring guide:** [docs/MAP-ADMIN-RUNBOOK.md](docs/MAP-ADMIN-RUNBOOK.md)
- **Client data format (GeoJSON/CSV):** [docs/CLIENT-MAP-FORMAT.md](docs/CLIENT-MAP-FORMAT.md)
- **Feature overview:** [docs/FEATURE-MALL-MAP.md](docs/FEATURE-MALL-MAP.md)
