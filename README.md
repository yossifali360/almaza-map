# Almaza Indoor Map

Interactive indoor mall map using **MapLibre GL**, with a **Laravel** backend for map data, amenities CRUD, GeoJSON/CSV import, and AutoCAD **DXF** import.

## Run

```bash
cd C:\Users\Youssef\Desktop\almaza-map
npm install

# Terminal 1 — API + admin
npm run dev:api

# Terminal 2 — map UI (proxies /api → :8000)
npm run dev

# Terminal 3 — React admin / Map Studio
npm run dev:admin
```

- Map: http://localhost:5173  
- Admin: http://localhost:5174 (or Laravel `/admin` if configured)
- Token: `backend/.env` → `ADMIN_TOKEN`

First-time backend setup:

```bash
cd backend
composer install
php artisan migrate
php artisan storage:link
php artisan map:seed-from-static
```

## Features

- Pitched indoor map with dark basemap + vector shops / paths / POIs from your API
- Floor switcher, search, categories, POI detail, A→B routing, find-my-car
- Admin: amenities / floors / features CRUD + GeoJSON/CSV + DXF import

## Data

- **Runtime:** Laravel API `/api/v1/*` (seeded from `public/data` or authored in admin)
- **Static seed source:** `public/data/places.json`, `floors.json`, `amenities.json`, `features.geojson`
- **Backend API (responses / contract):** [docs/BACKEND-API.md](docs/BACKEND-API.md)
- **Feature placement plan (lat/lng, draw, save):** [docs/FEATURE-PLACEMENT-PLAN.md](docs/FEATURE-PLACEMENT-PLAN.md)
- **Authoring guide:** [docs/MAP-ADMIN-RUNBOOK.md](docs/MAP-ADMIN-RUNBOOK.md)
- **Client data format (GeoJSON/CSV):** [docs/CLIENT-MAP-FORMAT.md](docs/CLIENT-MAP-FORMAT.md)
- **Feature overview:** [docs/FEATURE-MALL-MAP.md](docs/FEATURE-MALL-MAP.md)
