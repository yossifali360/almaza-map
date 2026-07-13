/**
 * Export Almaza GeoJSON → ASCII DXF (one file per floor).
 * CAD units = meters east/north of place origin (matches Admin DXF origin_scale).
 *
 * Usage: node scripts/export-almaza-dxf.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "docs", "examples", "almaza-dxf");

const places = JSON.parse(
  fs.readFileSync(path.join(root, "public/data/places.json"), "utf8")
);
const floors = JSON.parse(
  fs.readFileSync(path.join(root, "public/data/floors.json"), "utf8")
);
const fc = JSON.parse(
  fs.readFileSync(path.join(root, "public/data/features.geojson"), "utf8")
);

const place = places[0];
const ORIGIN_LNG = place.location.lng;
const ORIGIN_LAT = place.location.lat;
const M_PER_DEG_LAT = 111320.0;
const M_PER_DEG_LNG = 111320.0 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

/** Map Almaza feature type/class → DXF layer name (client-friendly). */
function layerFor(props) {
  if (props.class === "path" || props.type === "routing" || props.type === "path-network") {
    return "PATH";
  }
  const t = String(props.type || "OTHER").toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
  const map = {
    SHOP: "SHOP",
    "SHOP-BOOTH": "SHOP_BOOTH",
    DINING: "DINING",
    "DINING-BOOTH": "DINING_BOOTH",
    ENTERTAINMENT: "ENTERTAINMENT",
    "ANCHOR-SHOP": "ANCHOR_SHOP",
    "ANCHOR-ENTERTAINMENT": "ANCHOR_ENTERTAINMENT",
    FACILITIES: "FACILITIES",
    ELEVATOR: "ELEVATOR",
    ESCALATOR: "ESCALATOR",
    POI: "POI",
    FLOOR: "FLOOR",
    FOOTPRINT: "FLOOR",
    OPENING: "OPENING",
    OPENING_WALL: "OPENING_WALL",
    PRIVATE: "PRIVATE",
    LANDMARK: "POI",
  };
  if (map[t]) return map[t];
  if (t.startsWith("PARKING_BAYS")) return "PARKING";
  return "OTHER";
}

/** Include only layers useful as a client DXF example. */
const INCLUDE_LAYERS = new Set([
  "SHOP",
  "SHOP_BOOTH",
  "DINING",
  "DINING_BOOTH",
  "ANCHOR_SHOP",
  "ENTERTAINMENT",
  "FACILITIES",
  "ELEVATOR",
  "ESCALATOR",
  "PATH",
  "POI",
  "FLOOR",
  "PARKING",
]);

function lngLatToCad(lng, lat) {
  const x = (lng - ORIGIN_LNG) * M_PER_DEG_LNG;
  const y = (lat - ORIGIN_LAT) * M_PER_DEG_LAT;
  return [round(x), round(y)];
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

function ringToCad(ring) {
  return ring.map(([lng, lat]) => lngLatToCad(lng, lat));
}

function pairs(code, value) {
  return `${code}\n${value}\n`;
}

function writeLwPolyline(layer, pts, closed) {
  let s = "";
  s += pairs(0, "LWPOLYLINE");
  s += pairs(8, layer);
  s += pairs(90, pts.length);
  s += pairs(70, closed ? 1 : 0);
  for (const [x, y] of pts) {
    s += pairs(10, x);
    s += pairs(20, y);
  }
  return s;
}

function writePoint(layer, x, y) {
  let s = "";
  s += pairs(0, "POINT");
  s += pairs(8, layer);
  s += pairs(10, x);
  s += pairs(20, y);
  return s;
}

function geometryEntities(layer, geometry) {
  let out = "";
  if (!geometry) return out;

  if (geometry.type === "Point") {
    const [x, y] = lngLatToCad(geometry.coordinates[0], geometry.coordinates[1]);
    return writePoint(layer, x, y);
  }

  if (geometry.type === "LineString") {
    const pts = ringToCad(geometry.coordinates);
    if (pts.length >= 2) out += writeLwPolyline(layer, pts, false);
    return out;
  }

  if (geometry.type === "MultiLineString") {
    for (const line of geometry.coordinates) {
      const pts = ringToCad(line);
      if (pts.length >= 2) out += writeLwPolyline(layer, pts, false);
    }
    return out;
  }

  if (geometry.type === "Polygon") {
    const ring = geometry.coordinates[0];
    if (ring?.length >= 3) {
      const pts = ringToCad(ring);
      // drop duplicate close point if present
      if (
        pts.length > 1 &&
        pts[0][0] === pts[pts.length - 1][0] &&
        pts[0][1] === pts[pts.length - 1][1]
      ) {
        pts.pop();
      }
      if (pts.length >= 3) out += writeLwPolyline(layer, pts, true);
    }
    return out;
  }

  if (geometry.type === "MultiPolygon") {
    for (const poly of geometry.coordinates) {
      const ring = poly[0];
      if (!ring || ring.length < 3) continue;
      const pts = ringToCad(ring);
      if (
        pts.length > 1 &&
        pts[0][0] === pts[pts.length - 1][0] &&
        pts[0][1] === pts[pts.length - 1][1]
      ) {
        pts.pop();
      }
      if (pts.length >= 3) out += writeLwPolyline(layer, pts, true);
    }
  }

  return out;
}

function buildDxf(entities, layers, extents) {
  let s = "";
  s += pairs(0, "SECTION");
  s += pairs(2, "HEADER");
  s += pairs(9, "$ACADVER");
  s += pairs(1, "AC1014");
  s += pairs(9, "$INSUNITS");
  s += pairs(70, 6); // meters
  s += pairs(9, "$EXTMIN");
  s += pairs(10, extents.minX);
  s += pairs(20, extents.minY);
  s += pairs(9, "$EXTMAX");
  s += pairs(10, extents.maxX);
  s += pairs(20, extents.maxY);
  s += pairs(0, "ENDSEC");

  s += pairs(0, "SECTION");
  s += pairs(2, "TABLES");
  s += pairs(0, "TABLE");
  s += pairs(2, "LAYER");
  s += pairs(70, layers.length);
  for (const name of layers) {
    s += pairs(0, "LAYER");
    s += pairs(2, name);
    s += pairs(70, 0);
    s += pairs(62, 7);
    s += pairs(6, "CONTINUOUS");
  }
  s += pairs(0, "ENDTAB");
  s += pairs(0, "ENDSEC");

  s += pairs(0, "SECTION");
  s += pairs(2, "ENTITIES");
  s += entities;
  s += pairs(0, "ENDSEC");
  s += pairs(0, "EOF");
  return s;
}

function slug(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

fs.mkdirSync(outDir, { recursive: true });

const summary = [];

for (const floor of floors) {
  const level = floor.level;
  const feats = fc.features.filter((f) => Number(f.properties?.level) === Number(level));

  let entities = "";
  const layerSet = new Set();
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  let count = 0;

  const bump = (x, y) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  for (const f of feats) {
    const layer = layerFor(f.properties || {});
    if (!INCLUDE_LAYERS.has(layer)) continue;
    layerSet.add(layer);
    const chunk = geometryEntities(layer, f.geometry);
    if (!chunk) continue;
    entities += chunk;
    count++;
    // rough extents from geometry
    const g = f.geometry;
    const walk = (lng, lat) => {
      const [x, y] = lngLatToCad(lng, lat);
      bump(x, y);
    };
    if (g.type === "Point") walk(g.coordinates[0], g.coordinates[1]);
    else if (g.type === "LineString") g.coordinates.forEach(([lng, lat]) => walk(lng, lat));
    else if (g.type === "MultiLineString")
      g.coordinates.forEach((line) => line.forEach(([lng, lat]) => walk(lng, lat)));
    else if (g.type === "Polygon")
      g.coordinates[0].forEach(([lng, lat]) => walk(lng, lat));
    else if (g.type === "MultiPolygon")
      g.coordinates.forEach((poly) => poly[0].forEach(([lng, lat]) => walk(lng, lat)));
  }

  if (!Number.isFinite(minX)) {
    minX = minY = -1;
    maxX = maxY = 1;
  }

  const layers = [...layerSet].sort();
  const dxf = buildDxf(entities, layers, { minX, minY, maxX, maxY });
  const fileName = `almaza-${slug(floor.name)}-level-${String(level).replace(".", "p")}.dxf`;
  const filePath = path.join(outDir, fileName);
  fs.writeFileSync(filePath, dxf, "utf8");

  summary.push({
    file: fileName,
    floor: floor.name,
    level,
    features: count,
    layers,
    bytes: Buffer.byteLength(dxf, "utf8"),
  });
  console.log(`Wrote ${fileName} (${count} features, ${layers.length} layers)`);
}

const readme = `# Almaza sample DXF (for clients)

Generated from \`public/data/features.geojson\` — **example deliverable format**, not a substitute for engineering CAD.

## Coordinate system

- Units: **meters**
- Origin \`(0, 0)\` = City Centre Almaza place center  
  \`lng ${ORIGIN_LNG}\`, \`lat ${ORIGIN_LAT}\`
- \`X\` = east meters, \`Y\` = north meters (WGS84 local tangent)

## Re-import in this admin

1. Admin → **DXF (advanced)** → upload one file
2. Choose the matching **Floor**
3. Map layers:
   - \`SHOP\` → shop
   - \`SHOP_BOOTH\` → shop-booth
   - \`DINING\` / \`DINING_BOOTH\` → dining / dining-booth
   - \`PATH\` → path-network
   - \`POI\` → poi
   - \`ELEVATOR\` / \`ESCALATOR\` → elevator / escalator
   - \`FACILITIES\` → facilities
   - \`PARKING\` → parking_bays0 (or skip)
4. Georeference mode: **origin + scale**
   - CAD origin X/Y = \`0\` / \`0\`
   - Origin lng/lat = \`${ORIGIN_LNG}\` / \`${ORIGIN_LAT}\`
   - Meters per CAD unit = \`1\`
   - Rotation = \`0\`

## Files

| File | Floor | Level | Features |
|------|-------|-------|----------|
${summary
  .map(
    (s) =>
      `| \`${s.file}\` | ${s.floor} | ${s.level} | ${s.features} |`
  )
  .join("\n")}

## Layers present

${[...new Set(summary.flatMap((s) => s.layers))]
  .sort()
  .map((l) => `- \`${l}\``)
  .join("\n")}

## Note for clients

- Prefer **one DXF per floor** (as these files).
- Closed polylines = shops / rooms; open polylines on \`PATH\` = walk corridors.
- Real projects may use their own CAD origin; then tell us origin_scale or floor anchors.
`;

fs.writeFileSync(path.join(outDir, "README.md"), readme, "utf8");
fs.writeFileSync(
  path.join(outDir, "manifest.json"),
  JSON.stringify(
    {
      place: place.name,
      origin: { lng: ORIGIN_LNG, lat: ORIGIN_LAT, units: "meters" },
      import_hint: {
        geo_mode: "origin_scale",
        origin_x: 0,
        origin_y: 0,
        origin_lng: ORIGIN_LNG,
        origin_lat: ORIGIN_LAT,
        meters_per_unit: 1,
        rotation_deg: 0,
      },
      files: summary,
    },
    null,
    2
  ),
  "utf8"
);

console.log(`\nDone → ${outDir}`);
