# Mall Map Client Data Format

**Recommended exchange format:** GeoJSON FeatureCollection (WGS84).

This matches what Map Studio saves and what `GET /api/v1/features` returns. Clients do **not** need AutoCAD.

**How data gets into the product today:** operators draw or adjust geometry in **Map Studio** (`admin/` → Studio), or use Features CRUD. There is **no** bulk GeoJSON/CSV/DXF upload screen in the React admin SPA.

Full HTTP shapes: [BACKEND-API.md](./BACKEND-API.md).

| Format | Use when | Ingest path today |
|--------|----------|-------------------|
| **GeoJSON** (preferred) | Shops, corridors, POIs with real coordinates | Draw in Map Studio / Features CRUD |
| Partner GeoJSON (QGIS, geojson.io) | Hand-off from clients | Operator redraws/imports manually into Studio |
| DXF / CSV bulk upload | — | **Not available in current SPA** |

---

## GeoJSON (required shape)

```json
{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "id": "shop-001",
      "properties": {
        "type": "shop",
        "level": 0,
        "title": "Nike",
        "title_i18n": { "en": "Nike", "ar": "نايك" },
        "store_id": "optional-store-uuid",
        "floor_id": "optional-floor-uuid"
      },
      "geometry": {
        "type": "Polygon",
        "coordinates": [[[31.365, 30.0815], [31.3652, 30.0815], [31.3652, 30.08165], [31.365, 30.08165], [31.365, 30.0815]]]
      }
    }
  ]
}
```

### Rules

1. Coordinates are **`[longitude, latitude]`** (not lat,lng).  
2. Use real-world WGS84 (same as Google Maps). No CAD local units.  
3. Every feature needs `properties.type` and usually `properties.level`.  
4. Geometry types:
   - **Polygon / MultiPolygon** → shops, facilities (3D boxes on map)  
   - **LineString** → `path-network` walk corridors  
   - **Point** → gates, POIs  

### Allowed `type` values (common)

`shop`, `facilities`, `dead-zone`, `path-network`, `gate`, `elevator`, `escalator`, `stairs`, `poi`, `floor`, plus legacy (`dining`, `entertainment`, `shop-booth`, parking_* …). Full list: BACKEND-API §4 / `GET /api/v1/admin/features/meta`.

### How partners can produce GeoJSON

- [geojson.io](https://geojson.io) — draw polygons, export  
- QGIS / ArcGIS — export GeoJSON  
- Surveying partner / developers  

Then hand the file to an operator who recreates or pastes geometry via **Map Studio**.

---

## Public vs Studio properties

Public/Studio GeoJSON properties are built by `MapFeature::toGeoJsonFeature()` (sparse — nulls omitted). Visitor relies on: `id`, `type`, `level`, `title` / `store_name` / `facility_name`, `store_id` / `subcategory_id` / `category_id`, `facility_id`, `color`, `x`/`y`, `logo_*`, `pair_code`, `host_feature_id`, `class`, `usecase`. See BACKEND-API §5.5.

---

## Why not raw DXF alone?

DXF is local drawing units and needs georeferencing. GeoJSON with lng/lat is portable worldwide. DXF import UI is **out of scope** for the current React admin; keep CAD workflows offline and deliver WGS84 GeoJSON instead.
