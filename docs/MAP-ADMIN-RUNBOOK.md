# Map Admin Runbook

How to run and operate the **current** admin SPA + visitor map.  
API contracts: [BACKEND-API.md](./BACKEND-API.md). Product overview: [FEATURE-MALL-MAP.md](./FEATURE-MALL-MAP.md).

## Run locally

**Terminal 1 — API**

```bash
cd backend
php artisan serve --host=127.0.0.1 --port=8000
```

**Terminal 2 — visitor map**

```bash
npm run dev
```

**Terminal 3 — admin SPA**

```bash
cd admin
npm run dev
```

| App | URL |
|-----|-----|
| Visitor map | http://localhost:5173 (proxies `/api` → Laravel) |
| Admin SPA | http://localhost:5174 |
| API | http://127.0.0.1:8000 |

Login on the admin SPA with the token from `backend/.env` (`ADMIN_TOKEN`, default historically `almaza-admin-temp`).

Also: `php artisan migrate` · `php artisan storage:link`

---

## Day-to-day authoring (Map Studio)

1. Admin → **Places** — set mall name + `location.{lat,lng}` (map center).  
2. **Floors** — stable numeric `level` (e.g. ground = `0`).  
3. **Categories → Subcategories → Shops** — catalog + logos.  
4. **Facilities** — toilets/ATM catalog + icons.  
5. **Map Studio** — pick floor → draw:
   - `path-network` corridors first  
   - shop / facilities polygons  
   - `gate` points on shop edges (`host_feature_id`)  
   - elevator / escalator / stairs (`pair_code` across floors)  
   - `dead-zone` where walking must not cut through  
6. Hard-refresh visitor map → verify floor switcher, side menu, directions.

Details: [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md), [WALKABLE-AREAS.md](./WALKABLE-AREAS.md).

---

## Seed (empty DB only)

Dashboard → **Seed from static**, or:

```bash
cd backend && php artisan map:seed-from-static
```

Upserts fixed IDs from `public/data`. **Do not run on a DB that already has Studio-drawn geometry.**

---

## Checklist for a store on the map

- [ ] Catalog **Shop** exists (category → subcategory → shop + optional logo)  
- [ ] Floor `level` matches feature `level`  
- [ ] Studio polygon `type` (usually `shop`) + `store_id` linked  
- [ ] `placement_status` = placed (auto when geometry saved)  
- [ ] Coordinates WGS84 `[lng, lat]`  
- [ ] Optional gate on corridor for directions  
- [ ] Verified on visitor map after refresh  

---

## Not in the React admin (yet)

There is **no** GeoJSON/CSV bulk import page and **no** DXF import page in `admin/`.  
If a partner delivers GeoJSON, draw/edit it in **Map Studio** (or Features table).  
External format notes (for partners): [CLIENT-MAP-FORMAT.md](./CLIENT-MAP-FORMAT.md).
