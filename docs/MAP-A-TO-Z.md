# Mall Map A→Z — Location, Raster, Tiles & New Malls

Complete guide for this project (Almaza Map).  
**English** first · **العربية** below.

> **Current product contracts:** [BACKEND-API.md](BACKEND-API.md) · [FEATURE-MALL-MAP.md](FEATURE-MALL-MAP.md) · [FEATURE-PLACEMENT-PLAN.md](FEATURE-PLACEMENT-PLAN.md) · [MAP-ADMIN-RUNBOOK.md](MAP-ADMIN-RUNBOOK.md)  
> Geometry is authored in **Map Studio** (WGS84 GeoJSON). DXF/CSV bulk import is **not** in the React admin SPA.

Related (partner GeoJSON shape): [CLIENT-MAP-FORMAT.md](CLIENT-MAP-FORMAT.md)

---

# English

## 1. Big picture — what draws on the screen?

The map is **three layers stacked**:

```
┌─────────────────────────────────────────┐
│  3. Vector features (shops, paths, POIs) │  ← Laravel GET /api/v1/features
│     colored extruded polygons, icons     │
├─────────────────────────────────────────┤
│  2. Indoor floorplan RASTER (optional)   │  ← PNG tiles XYZ per floor
│     detailed grey mall + parking drawing │
├─────────────────────────────────────────┤
│  1. Street basemap (always)              │  ← Carto dark OSM tiles XYZ
│     roads, Arabic labels, OSM buildings  │
└─────────────────────────────────────────┘
```

| Layer | Source in this repo | Can turn off? |
|-------|---------------------|---------------|
| Basemap | `basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png` in `src/lib/almazaStyle.ts` | Code change only |
| Indoor raster | `(removed — no indoor raster tiles)` in `src/lib/style.ts` | `VITE_MAP_SHOW_RASTER=false` in **repo root** `.env` |
| Shops / POIs | SQLite via `GET /api/v1/features` | Clear DB or don’t seed |

MapLibre GL (browser) paints all of this. The camera **centers** on the mall’s lat/lng.

---

## 2. Where do I put the mall location?

### Primary place (map center)

**File (seed source):** `public/data/places.json`

```json
{
  "id": "…",
  "name": "City Center Almaza",
  "location": { "lat": 30.081438, "lng": 31.365422 }
}
```

After seed, the same values live in the DB table `places` (`lat`, `lng`).

**Admin SPA:** http://localhost:5174 → **Places** (set `location.{lat,lng}`).


**Frontend use:** `MapView` reads `data.place.location` and sets MapLibre `center: [lng, lat]`.

Coordinates are **WGS84**: longitude first in GeoJSON/MapLibre (`[lng, lat]`), lat/lng object in `places.json`.

### Floor corner anchors (for DXF georeferencing)

**File:** `public/data/floors.json` → each floor has `anchors` (4 corners: NW, NE, SW, SE).

Example:

```json
"anchors": [
  { "lat": 30.082068, "lng": 31.364693 },
  { "lat": 30.082068, "lng": 31.366151 },
  { "lat": 30.080807, "lng": 31.364693 },
  { "lat": 30.080807, "lng": 31.366151 }
]
```

These do **not** move the camera. They tell the DXF importer how to stretch CAD drawing units onto the real Earth rectangle of that floor.

### Env related to location / data path

| Variable | File | Meaning |
|----------|------|---------|
| `MAP_STATIC_DATA_PATH` | `backend/.env` | Folder used by `php artisan map:seed-from-static` (default: `public/data`) |
| `FRONTEND_URL` | `backend/.env` | Map UI URL for CORS |
| `ADMIN_TOKEN` | `backend/.env` | Admin login |
| `VITE_MAP_SHOW_RASTER` | **root** `.env` | `true` / `false` — show external tile CDN indoor tiles |

There is **no** env for mall lat/lng — put coordinates in `places.json` / admin / DB.

---

## 3. What is a RASTER (in this project)?

A **raster** here means **images** (PNG), not vector polygons.

Two different rasters exist:

1. **Basemap raster** — street map pictures (Carto/OSM). Always used.
2. **Indoor floorplan raster** — painted floor plans of Almaza (from external tile CDN CDN), one tile set **per floor level**.

When people say “the grey mall shape”, they usually mean the **indoor floorplan raster**.

### Why “frames” / tiles and `{z}/{x}/{y}`?

A full mall floorplan at high zoom is huge (many megapixels). Loading one giant image would be slow and wasteful.

So the industry uses a **tile pyramid**:

- The world (or the mall area) is cut into a grid of small **256×256 PNG** squares.
- **`z`** = zoom level (how deep you are; more zoom → more tiles, finer detail).
- **`x`**, **`y`** = column and row of that square in the grid at that zoom.

MapLibre asks only for the tiles visible on screen, e.g.:

```text
https://…/ccal3/0/17/76543/51234.png
                 │  │  │     └── y
                 │  │  └─────── x
                 │  └────────── z (zoom)
                 └───────────── LEVEL (floor: 0, 1, -1, …)
```

That is why the URL template is:

```text
…/ccal3/{LEVEL}/{z}/{x}/{y}.png
```

**“Frames”** ≈ those tile PNGs. The browser stitches them into one continuous floorplan.

Tiles are **already georeferenced**: each `(z,x,y)` maps to a known lat/lng bounding box on Earth. You do not “place” each PNG by hand in this app — whoever published the tile set did that once.

---

## 4. What if we don’t use the indoor raster?

Set in **repo root** `.env`:

```env
VITE_MAP_SHOW_RASTER=false
```

Restart `npm run dev`, hard-refresh the browser.

**You still see:** dark street basemap (OSM building rectangle, roads, parking outlines from OSM).

**You lose:** the detailed indoor grey drawing (shops outline painting, parking stall art, etc.).

**You can still have:** vector shops/paths/POIs from the API if they exist in the DB — those are independent of the raster.

Useful for:

- Debugging placement without the floorplan picture
- Another mall where you have no external tile CDN tiles yet
- Comparing “OSM only” vs “indoor overlay”

---

## 5. How the data flows (A→Z)

```text
A. Decide mall lat/lng          → admin Place (`location`) / places seed
B. Define floors                → admin Floors / floors seed
C. Optional: indoor raster tiles → CDN URL in style.ts (or skip)
D. Author geometry in Map Studio → WGS84 GeoJSON on map_features
   (partners may hand GeoJSON; operator redraws in Studio)
E. Optional empty-DB seed       → public/data → SQLite
F. Frontend loads API             → MapLibre draws vectors
G. Map centers on Place           → jumpTo([lng, lat])
H. Floor switch                   → filter features by level + swap raster LEVEL
```

Seed command:

```bash
cd backend
php artisan map:seed-from-static          # upsert from public/data
php artisan map:seed-from-static --fresh  # wipe map tables then seed
```

---

## 6. How to create this for another mall

### Option A — Vector only (no indoor raster) — fastest

1. Create a new Place with the mall’s real `location.{lat,lng}`.
2. Create Floors (`level` 0, 1, …).
3. Draw shops/paths in **Map Studio** as WGS84 `[lng, lat]` (see [CLIENT-MAP-FORMAT.md](CLIENT-MAP-FORMAT.md) / [FEATURE-PLACEMENT-PLAN.md](FEATURE-PLACEMENT-PLAN.md)).
4. Or (empty DB only) replace `public/data` and `php artisan map:seed-from-static`.

5. Keep `VITE_MAP_SHOW_RASTER=false` (or leave Almaza tiles off so they don’t show in the wrong city).
6. Change map center/bearing/zoom in `almazaStyle.ts` / `MapView` if needed.

Result: street map + your polygons. No grey indoor floorplan.

### Option B — Add your own indoor raster tiles

You need a **tile set** (pyramid of PNGs) for each floor, hosted somewhere MapLibre can fetch.

Typical pipeline (outside this repo; tools vary):

1. Get a floorplan image or CAD export (high-res PNG/PDF).
2. **Georeference** it in GIS (QGIS) so the image corners match real lat/lng (or match your floor anchors).
3. **Cut tiles** with a tiler (e.g. `gdal2tiles`, MapTiler, tippecanoe-style raster workflows, commercial indoor map platforms).
4. Upload to CDN/S3 with a URL pattern like:

   ```text
   https://your-cdn.example/mall-id/{LEVEL}/{z}/{x}/{y}.png
   ```

5. Point `RASTER_URL` in `src/lib/style.ts` at that template.
6. Ensure `{LEVEL}` matches your floor `level` values (`0`, `1`, …).

Companies like external tile CDN / Mappedin / custom GIS teams often sell or generate this step. Almaza’s current tiles are **their** published set (`ccal3`), not generated by this Laravel app.

### Option C — CAD / DXF offline (no in-app importer)

The React admin has **no DXF import UI**. Offline workflow:

1. Export / georeference CAD in QGIS (or similar) to WGS84 GeoJSON.  
2. Recreate or paste polygons in **Map Studio**.  
3. Features live as WGS84 `geometry` in DB (raster not required).

Legacy `dxf_imports` table / Blade tools are not part of the current SPA product surface.

---

## 7. Anchors vs origin_scale (georeference)

| Mode | When | How |
|------|------|-----|
| `anchors` | Floor has 4 corner lat/lng | CAD min/max X/Y mapped bilinearly onto NW/NE/SW/SE |
| `origin_scale` | You know one CAD point = one lat/lng + scale | Translate, scale (meters/unit), rotate, convert meters → degrees |

After import, coordinates are normal GeoJSON — no further geo math at display time.

---

## 8. Env cheat sheet

**Root `.env` (Vite map UI):**

```env
VITE_MAP_SHOW_RASTER=true   # or false
```

**`backend/.env`:**

```env
ADMIN_TOKEN=local-dev-token
ADMIN_URL=http://localhost:5174
MAP_STATIC_DATA_PATH=C:\path\to\almaza-map\public\data
```

Restart Vite after changing `VITE_*`. Restart Laravel after changing backend env if config is cached.

---

## 9. Checklist — new mall go-live

- [ ] Place `location.{lat,lng}` correct (camera lands on the building)
- [ ] Floors created with correct `level` numbers
- [ ] Features in WGS84 via Map Studio (not DXF admin import — none in SPA)
- [ ] Path-network + gates if you need walking directions; dead-zones where needed
- [ ] Indoor raster: either your own tiles URL, or leave raster off
- [ ] Do **not** reuse Almaza `ccal3` tiles for another city
- [ ] Empty-DB seed **or** Studio draw + hard refresh map

---

## 10. Glossary

| Term | Meaning |
|------|---------|
| **WGS84** | GPS coordinate system (lng/lat used by Google Maps / MapLibre) |
| **GeoJSON** | JSON geometry with `[lng, lat]` coordinates |
| **Raster** | Pixel image tiles (PNG) |
| **Vector** | Shapes defined by coordinates (polygons, lines, points) |
| **XYZ tiles** | Standard tile URL scheme `{z}/{x}/{y}` |
| **LEVEL** | Floor index in the indoor tile URL |
| **Anchors** | Four real-world corners used to place CAD onto the map |
| **Basemap** | Background street map |
| **Georeference** | Convert local CAD units → Earth lng/lat |

---

## 11. Categories, Shops, Facilities & Map Studio (admin)

**Admin UI:** React SPA in [`admin/`](../admin/) (`cd admin && npm run dev` → http://localhost:5174).  
**Admin APIs:** Laravel JSON under `/api/v1/admin/*` with header `X-Admin-Token` (same `ADMIN_TOKEN`).  
Login body: `{ "token": "…" }` — see [BACKEND-API.md](BACKEND-API.md).

**Hierarchy:** Category → Subcategory → Shop/Store → Feature (`store_id` on polygon).  
Facilities are a separate catalog linked via `facility_id` (`type = facilities`).

| Concept | Meaning |
|---------|---------|
| **X / Y / Z** | longitude / latitude / floor `level` |
| **unplaced** | Draft — not shown on visitor map (`placement_status`) |
| **placed** | Has WGS84 geometry — shown via `/api/v1/features` |
| **Map Studio** | SPA `/studio` — Terra Draw + optional local PNG trace overlay |
| **Ways** | `type=path-network` + `class=path` LineStrings for walking directions |
| **Gates** | Points with `host_feature_id` for shop entrances |
| **Dead zones** | Polygons that block client-side routing shortcuts |

**Admin nav:** Dashboard, Places, Floors, Categories, Subcategories, Shops, Facilities, Features, Map Studio.

There is **no** GeoJSON/CSV/DXF import page and **no** Amenities/Groups pages in the current SPA.

---

# العربية

## 1. الصورة الكبيرة — ماذا يظهر على الشاشة؟

الخريطة مكوّنة من **ثلاث طبقات فوق بعض**:

```
┌─────────────────────────────────────────┐
│  3. معالم متجهة (محلات، ممرات، نقاط)     │  ← GET /api/v1/features
│     مضلعات ملونة وأيقونات                 │
├─────────────────────────────────────────┤
│  2. راستر المخطط الداخلي (اختياري)        │  ← بلاطات PNG لكل دور
│     رسم المول الرمادي التفصيلي والمواقف   │
├─────────────────────────────────────────┤
│  1. خريطة الشوارع (دائماً)                │  ← بلاطات Carto/OSM
│     طرق، أسماء عربية، مباني OSM           │
└─────────────────────────────────────────┘
```

| الطبقة | مصدرها في المشروع | هل يمكن إيقافها؟ |
|--------|-------------------|------------------|
| خريطة الشوارع | `almazaStyle.ts` → Carto | بتعديل الكود فقط |
| راستر الأدوار الداخلية | `style.ts` → external tile CDN | `VITE_MAP_SHOW_RASTER=false` في `.env` **بجذر المشروع** |
| المحلات / النقاط | قاعدة البيانات عبر `/api/v1/features` | تفريغ الجدول أو عدم الـ seed |

مكتبة **MapLibre** في المتصفح ترسم كل شيء. الكاميرا تتمركز على **موقع المول** (خط طول / عرض).

---

## 2. أين أضع موقع المول؟

### الموقع الأساسي (مركز الخريطة)

**ملف المصدر:** `public/data/places.json`

```json
{
  "name": "City Center Almaza",
  "location": { "lat": 30.081438, "lng": 31.365422 }
}
```

بعد الـ seed تُحفظ في جدول `places` (`lat`, `lng`).

**لوحة الإدارة:** http://localhost:5174 → Places (`location.{lat,lng}`).


**الواجهة:** تقرأ الموقع وتضبط `center: [lng, lat]`.

الإحداثيات بنظام **WGS84**. في GeoJSON/MapLibre الترتيب `[خط_الطول, خط_العرض]`.

### مراسي الدور (للربط الجغرافي لملفات DXF)

في `public/data/floors.json` لكل دور حقل `anchors` (أربع زوايا: شمال غرب، شمال شرق، جنوب غرب، جنوب شرق).

لا تحرّك الكاميرا؛ تستخدم فقط عند استيراد AutoCAD لمدّ رسم CAD على أرض الواقع.

### متغيرات البيئة المتعلقة بالموقع

| المتغير | الملف | المعنى |
|---------|-------|--------|
| `MAP_STATIC_DATA_PATH` | `backend/.env` | مجلد بيانات الـ seed |
| `FRONTEND_URL` | `backend/.env` | عنوان واجهة الخريطة |
| `ADMIN_TOKEN` | `backend/.env` | توكن الأدمن |
| `VITE_MAP_SHOW_RASTER` | `.env` بجذر المشروع | إظهار/إخفاء بلاطات المخطط الداخلي |

**لا يوجد** متغير بيئة لخط الطول/العرض — ضع الإحداثيات في `places.json` أو الأدمن أو قاعدة البيانات.

---

## 3. ما هو الـ RASTER في هذا المشروع؟

**الراستر** هنا = **صور** (PNG) وليست مضلعات متجهة.

نوعان:

1. **راستر خريطة الشوارع** — صور الطرق (Carto/OSM). مستخدم دائماً.
2. **راستر المخطط الداخلي** — رسوم أدوار المول (من CDN لـ external tile CDN)، مجموعة بلاطات **لكل دور**.

عندما تقول «شكل المول الرمادي»، غالباً تقصد **راستر المخطط الداخلي**.

### لماذا تُقطَّع إلى إطارات / بلاطات و`{z}/{x}/{y}`؟

صورة دور كامل بدقة عالية ضخمة. تحميل صورة واحدة ثقيل وبطيء.

الحل الشائع عالمياً: **هرم بلاطات (tile pyramid)**:

- تُقسَّم المنطقة إلى مربعات صغيرة **256×256** بكسل.
- **`z`** = مستوى التكبير (كل ما زوّمت أكثر، بلاطات أدق أكثر).
- **`x`**, **`y`** = رقم العمود والصف في الشبكة عند ذلك التكبير.

MapLibre يطلب فقط البلاطات الظاهرة على الشاشة، مثل:

```text
…/ccal3/0/17/76543/51234.png
         │  │  │     └── y
         │  │  └─────── x
         │  └────────── z
         └───────────── LEVEL (رقم الدور)
```

قالب الرابط في المشروع:

```text
…/ccal3/{LEVEL}/{z}/{x}/{y}.png
```

**«الإطارات»** ≈ ملفات PNG هذه. المتصفح يلصقها لتصبح مخططاً متصلاً.

البلاطات **مُسجَّلة جغرافياً مسبقاً**: كل `(z,x,y)` يقابل مستطيلاً معروفاً على الخريطة العالمية. هذا التطبيق لا يضع كل صورة يدوياً — ناشر مجموعة البلاطات فعل ذلك مرة واحدة.

---

## 4. ماذا لو لم نستخدم الراستر الداخلي؟

في `.env` بجذر المشروع:

```env
VITE_MAP_SHOW_RASTER=false
```

أعد تشغيل `npm run dev` ثم حدّث الصفحة بقوة.

**يبقى:** خريطة الشوارع الداكنة (مبنى OSM، طرق، مواقف تقريبية من OSM).

**يختفي:** الرسم الداخلي التفصيلي الرمادي للمول.

**يمكن أن يبقى:** محلات/ممرات متجهة من الـ API إن وُجدت في قاعدة البيانات — مستقلة عن الراستر.

مفيد للتجربة، أو لمول جديد بلا بلاطات external tile CDN بعد.

---

## 5. تدفق العمل من الألف إلى الياء

```text
أ. تحديد lat/lng للمول     → places.json / الأدمن
ب. تعريف الأدوار والمراسي   → floors.json
ج. اختياري: بلاطات داخلية   → رابط CDN أو تعطيل الراستر
د. إدخال الهندسة:
      - GeoJSON بإحداثيات حقيقية (مُفضّل)
      - أو DXF + ربط جغرافي
هـ. Seed أو Import          → جدول map_features
و. الواجهة تجلب الـ API     → MapLibre يرسم
ز. التمركز على الـ Place
ح. تبديل الدور              → فلترة المعالم + تغيير LEVEL للراستر
```

```bash
cd backend
php artisan map:seed-from-static
php artisan map:seed-from-static --fresh
```

---

## 6. كيف ننشئ ذلك لمول آخر؟

### الخيار أ — متجه فقط (بدون راستر داخلي) — الأسرع

1. Place جديد بإحداثيات المول (`location.{lat,lng}`).
2. أدوار (`level` 0، 1، …).
3. ارسم المحلات/الممرات في **Map Studio** بنظام WGS84.
4. أو (قاعدة فارغة فقط) استبدل `public/data` ثم `map:seed-from-static`.

5. `VITE_MAP_SHOW_RASTER=false` (ولا تستخدم بلاطات ألماظة في مدينة أخرى).
6. عدّل المركز/الدوران/التكبير في الكود إن احتجت.

النتيجة: خريطة شوارع + مضلعاتك.

### الخيار ب — راستر داخلي خاص بمولك

تحتاج **مجموعة بلاطات** لكل دور على استضافة يمكن لـ MapLibre الوصول إليها.

مسار نموذجي (خارج هذا المشروع):

1. صورة مخطط دور أو تصدير CAD بدقة عالية.
2. **تسجيل جغرافي** في GIS (مثل QGIS) لمطابقة زوايا الصورة مع lat/lng.
3. **تقطيع بلاطات** (`gdal2tiles`، MapTiler، منصات خرائط داخلية…).
4. رفع على CDN بنمط:

   ```text
   https://your-cdn.example/mall-id/{LEVEL}/{z}/{x}/{y}.png
   ```

5. تغيير `RASTER_URL` في `src/lib/style.ts`.
6. تأكد أن `{LEVEL}` يطابق قيم `level` لأدوارك.

منصات مثل external tile CDN غالباً تولّد هذه الخطوة. بلاطات ألماظة الحالية (`ccal3`) منشورة من عندهم وليست مولَّدة من Laravel هنا.

### الخيار ج — CAD / DXF خارج التطبيق (لا مستورد في الأدمن الحالي)

لوحة React الحالية **ليس فيها** استيراد DXF:

1. حوّل CAD إلى GeoJSON WGS84 في QGIS (أو مشابه).  
2. أعد الرسم أو الصق الأشكال في **Map Studio**.  
3. تُحفظ المعالم كـ `geometry` على WGS84 (الراستر غير إلزامي).

---

## 7. المراسي مقابل الأصل والمقياس

| الوضع | متى | كيف |
|-------|-----|-----|
| `anchors` | الدور لديه 4 زوايا lat/lng | مطابقة حدود CAD على الزوايا |
| `origin_scale` | تعرف نقطة CAD = نقطة عالمية + مقياس | إزاحة، مقياس، دوران، ثم تحويل الأمتار إلى درجات |

بعد الاستيراد الإحداثيات عادية؛ لا تحويل جغرافي إضافي عند العرض.

---

## 8. ملخص متغيرات البيئة

**جذر المشروع (واجهة Vite):**

```env
VITE_MAP_SHOW_RASTER=true   # أو false
```

**`backend/.env`:**

```env
ADMIN_TOKEN=…
MAP_STATIC_DATA_PATH=…
FRONTEND_URL=http://localhost:5173
```

أعد تشغيل Vite بعد تغيير `VITE_*`.

---

## 9. قائمة تحقق — تشغيل مول جديد

- [ ] lat/lng صحيح (الكاميرا فوق المبنى)
- [ ] أدوار بأرقام `level` صحيحة
- [ ] معالم بـ WGS84 عبر Map Studio (لا تعتمد على استيراد DXF في الأدمن الحالي)
- [ ] شبكة ممرات إن أردت التوجيه
- [ ] راستر داخلي خاص بك، أو أوقف الراستر
- [ ] لا تعيد استخدام بلاطات `ccal3` لألماظة في مدينة أخرى
- [ ] Seed (DB فارغة) أو Studio ثم تحديث قوي للصفحة

---

## 10. قاموس مصطلحات

| المصطلح | المعنى |
|---------|--------|
| **WGS84** | نظام إحداثيات GPS |
| **GeoJSON** | هندسة JSON بإحداثيات `[lng, lat]` |
| **Raster / راستر** | صور بلاطات (PNG) |
| **Vector / متجه** | أشكال بإحداثيات (مضلع، خط، نقطة) |
| **XYZ** | نمط عنوان البلاطات `{z}/{x}/{y}` |
| **LEVEL** | رقم الدور في رابط البلاطات الداخلية |
| **Anchors / مراسي** | أربع زوايا عالمية لوضع رسم CAD |
| **Basemap** | طبقة الشوارع الخلفية |
| **Georeference / ربط جغرافي** | تحويل وحدات CAD إلى lng/lat |

---

*Last updated for the Almaza Map local stack (MapLibre visitor + React admin SPA + Laravel API). See BACKEND-API.md for exact response shapes.*
