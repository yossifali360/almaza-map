# Map Admin Runbook

## Run locally

**Terminal 1 — API + admin**

```bash
cd backend
php artisan serve --host=127.0.0.1 --port=8000
```

**Terminal 2 — map UI**

```bash
npm run dev
```

- Map: http://localhost:5173 (or 5174; proxies `/api` → Laravel)
- Admin: http://127.0.0.1:8000/admin  
- Token (from `backend/.env`): `almaza-admin-temp`

**Preferred client format:** [CLIENT-MAP-FORMAT.md](CLIENT-MAP-FORMAT.md) (GeoJSON / CSV).

---

## Easy path for any client (GeoJSON)

1. Admin → **Import GeoJSON/CSV**
2. Download the GeoJSON template
3. Client fills shops/paths/POIs with real **lng, lat**
4. Upload → done (no AutoCAD)

---

## Advanced: AutoCAD DXF

### 1. Draw in AutoCAD
1. Create layer e.g. `SHOP`
2. Draw closed polylines for stores
3. Export **ASCII DXF**

### 2. Import
1. Admin → **DXF (advanced)** → Upload
2. Map layers → `shop` / `path-network` / `skip`
3. Georeference (floor anchors or origin+scale)
4. Import → edit titles in Features

---

## Checklist for a store
- [ ] `type` + `level` set
- [ ] Geometry in WGS84 lng/lat (GeoJSON) **or** georeferenced DXF
- [ ] Title / amenity filled
- [ ] Verified on map after refresh
