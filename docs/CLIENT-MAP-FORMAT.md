# Mall Map Client Data Format

**Recommended format for all clients:** GeoJSON FeatureCollection (WGS84).

This is the standard the map API already uses. Clients do **not** need AutoCAD.

| Format | Use when | File |
|--------|----------|------|
| **GeoJSON** (preferred) | Shops, walkways, POIs with real coordinates | `.geojson` / `.json` |
| **CSV** | Simple POI pins only | `.csv` |
| DXF | Optional — CAD team only | `.dxf` (advanced) |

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
        "title_i18n": { "en": "Nike", "ar": "نايك" }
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
   - **Polygon / MultiPolygon** → stores, dining, facilities (3D boxes on map)
   - **LineString** → `path-network` walk routes
   - **Point** → POIs (ATM, toilets, entrances)

### Allowed `type` values
`shop`, `shop-booth`, `dining`, `dining-booth`, `entertainment`, `anchor-shop`, `facilities`, `elevator`, `escalator`, `poi`, `floor`, `path-network`, `parking_bays0`, …

### How clients can produce GeoJSON
- [geojson.io](https://geojson.io) — draw polygons, export
- QGIS / ArcGIS — export GeoJSON
- Google Earth (with conversion) / surveying partner
- Developers — any language that writes JSON

Download a ready template from admin: **Import GeoJSON/CSV → Download GeoJSON template**  
or `GET /admin/import/template.geojson` (while logged in).

---

## CSV (POIs only)

Header required:

```csv
id,title,type,level,lng,lat,amenity_id
poi-1,ATM,poi,0,31.36510,30.08158,
```

Import in admin the same page. Good for Excel users adding pins quickly.

---

## Admin import steps
1. Open `/admin` → **Import GeoJSON/CSV**
2. Download template → edit with your mall data
3. Choose default floor/level if needed
4. Upload → features appear on the map after refresh

---

## Why not “any DXF from the internet”?
DXF is local drawing units and needs georeferencing. GeoJSON with lng/lat is portable: any mall client can deliver the same format worldwide.
