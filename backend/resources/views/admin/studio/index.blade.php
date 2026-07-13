@extends('admin.layout')
@section('title', 'Map Studio')
@section('content')
<style>
    .studio-wrap { display: grid; grid-template-columns: 300px 1fr; gap: 1rem; min-height: 70vh; }
    .studio-map-wrap { position: relative; }
    #studio-map { height: 70vh; border-radius: 10px; border: 1px solid var(--border); }
    .studio-panel label { margin-top: 0.65rem; }
    .studio-tools { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.5rem 0; }
    .studio-tools button.active { outline: 2px solid var(--accent); }
    .studio-overlay-row button.active { outline: 2px solid var(--accent); }
    .studio-hint { font-size: 0.85rem; color: var(--muted); margin: 0.5rem 0; }
    .studio-kbd {
        display: inline-block;
        padding: 0.05rem 0.35rem;
        border: 1px solid var(--border);
        border-radius: 4px;
        font-size: 0.75rem;
        font-family: ui-monospace, monospace;
        background: rgba(255,255,255,0.04);
    }
    .studio-actions { display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.5rem 0; }
    #studio-metrics {
        margin-top: 0.75rem;
        padding: 0.65rem 0.75rem;
        border-radius: 8px;
        border: 1px solid var(--border);
        background: rgba(0,0,0,0.25);
        font-size: 0.82rem;
        line-height: 1.45;
        min-height: 4.5rem;
    }
    #studio-metrics strong { color: var(--accent, #00C1D5); }
    #studio-metrics .muted { color: var(--muted); }
    .studio-overlay-row { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; margin-top: 0.35rem; }
    .studio-overlay-row input[type="range"] { width: 100%; }
    .studio-floating-tip {
        position: absolute;
        z-index: 5;
        pointer-events: none;
        padding: 0.35rem 0.55rem;
        border-radius: 6px;
        background: rgba(15, 15, 18, 0.92);
        border: 1px solid #fbb03b;
        color: #fff;
        font-size: 0.75rem;
        line-height: 1.35;
        transform: translate(12px, 12px);
        max-width: 220px;
        display: none;
    }
    @media (max-width: 900px) {
        .studio-wrap { grid-template-columns: 1fr; }
        #studio-map { height: 50vh; }
    }
</style>

<h1>Map Studio</h1>
<p class="muted">Draw on the map: pick floor (Z), tool, optional store. Curves use Bézier handles. Trace a temporary 2D PNG, then save — the overlay file is deleted after save.</p>

<div class="studio-wrap">
    <div class="card studio-panel">
        <label>Floor (Z)</label>
        <select id="studio-floor">
            @foreach($floors as $fl)
                <option value="{{ $fl->level }}" data-floor-id="{{ $fl->id }}" @selected($fl->level == 0)>
                    {{ $fl->name }} (level {{ $fl->level }})
                </option>
            @endforeach
        </select>

        <label>Link store</label>
        <select id="studio-store">
            <option value="">— none —</option>
            @foreach($stores as $s)
                <option value="{{ $s->id }}">{{ $s->group?->name }} — {{ $s->name }}</option>
            @endforeach
        </select>

        <label>Title (optional)</label>
        <input id="studio-title" placeholder="Shop name">

        <p class="studio-hint">Tools</p>
        <div class="studio-tools">
            <button type="button" class="btn secondary" data-tool="select" id="tool-select">Select / Delete</button>
            <button type="button" class="btn secondary" data-tool="point" id="tool-point">Point</button>
            <button type="button" class="btn secondary" data-tool="polygon" id="tool-polygon">Shop polygon</button>
            <button type="button" class="btn secondary" data-tool="line" id="tool-line">Way (path)</button>
            <button type="button" class="btn secondary" data-tool="curve" id="tool-curve">Curve line</button>
        </div>
        <p class="studio-hint" id="studio-help">Select a tool, draw on the map, then Save drawing.</p>

        <div class="studio-actions">
            <button type="button" class="btn secondary" id="studio-undo" title="Ctrl+Z">Undo</button>
            <button type="button" class="btn secondary" id="studio-redo" title="Ctrl+Y">Redo</button>
            <button type="button" class="btn" id="studio-save">Save drawing</button>
            <button type="button" class="btn secondary" id="studio-clear">Clear draft</button>
            <button type="button" class="btn danger" id="studio-delete" style="display:none" disabled>Delete selected</button>
        </div>

        <label>Trace overlay (2D PNG)</label>
        <input type="file" id="studio-overlay-file" accept="image/png,image/jpeg,image/webp">
        <div class="studio-overlay-row">
            <label style="margin:0;flex:1">Opacity <span id="overlay-opacity-label">55%</span></label>
            <input type="range" id="studio-overlay-opacity" min="5" max="100" value="55">
        </div>
        <div class="studio-overlay-row">
            <button type="button" class="btn secondary" id="studio-overlay-edit" disabled>Adjust overlay</button>
            <button type="button" class="btn secondary" id="studio-overlay-fit" disabled>Fit to view</button>
            <button type="button" class="btn secondary" id="studio-overlay-remove" disabled>Remove overlay</button>
        </div>
        <p class="studio-hint">
            With <strong>Adjust overlay</strong> on: drag image to move · corner squares to resize · orange knob to rotate.
            Deleted after Save or Remove.
        </p>

        <div id="studio-metrics">
            <span class="muted">Draw a line or curve to see length, angle, and straight vs curved tips.</span>
        </div>

        <p class="studio-hint" style="margin-top:1rem">
            <strong>Select / Delete:</strong> click a saved shape, then Delete or <span class="studio-kbd">Delete</span>.<br>
            <strong>Curve:</strong> <span class="studio-kbd">Alt</span>+drag = curve · normal <strong>click</strong> = straight (also makes the next segment straight after a curve).<br>
            <span class="studio-kbd">Enter</span> finish · <strong>Undo / Redo:</strong> <span class="studio-kbd">Ctrl</span>+<span class="studio-kbd">Z</span> / <span class="studio-kbd">Y</span>.
        </p>
    </div>
    <div class="studio-map-wrap">
        <div id="studio-map"></div>
        <div id="studio-floating-tip" class="studio-floating-tip"></div>
    </div>
</div>

<link href="https://unpkg.com/maplibre-gl@3.3.1/dist/maplibre-gl.css" rel="stylesheet">
<link href="https://unpkg.com/@mapbox/mapbox-gl-draw@1.4.3/dist/mapbox-gl-draw.css" rel="stylesheet">
<script src="https://unpkg.com/maplibre-gl@3.3.1/dist/maplibre-gl.js"></script>
<script src="https://unpkg.com/@mapbox/mapbox-gl-draw@1.4.3/dist/mapbox-gl-draw.js"></script>
<script>
(function () {
  const place = @json($place ? ['lng' => $place->lng, 'lat' => $place->lat] : ['lng' => 31.365422, 'lat' => 30.081438]);
  const floorsPayload = @json($floorsPayload);
  const csrf = @json(csrf_token());
  const apiBase = @json(url('/admin/studio'));

  const floorEl = document.getElementById('studio-floor');
  const storeEl = document.getElementById('studio-store');
  const titleEl = document.getElementById('studio-title');
  const helpEl = document.getElementById('studio-help');
  const metricsEl = document.getElementById('studio-metrics');
  const tipEl = document.getElementById('studio-floating-tip');
  const undoBtn = document.getElementById('studio-undo');
  const redoBtn = document.getElementById('studio-redo');
  const overlayFileEl = document.getElementById('studio-overlay-file');
  const overlayOpacityEl = document.getElementById('studio-overlay-opacity');
  const overlayOpacityLabel = document.getElementById('overlay-opacity-label');
  const overlayRemoveBtn = document.getElementById('studio-overlay-remove');
  const overlayFitBtn = document.getElementById('studio-overlay-fit');
  const overlayEditBtn = document.getElementById('studio-overlay-edit');
  let overlayUseViewBounds = true;
  /** @type {number[][]|null} TL, TR, BR, BL */
  let overlayCorners = null;
  let overlayAdjusting = false;
  /** @type {null|{ mode: string, cornerIndex?: number, startLngLat: number[], startCorners: number[][], startAngle?: number, center?: number[] }} */
  let overlayDrag = null;
  const OVERLAY_GIZMO_LAYERS = ['overlay-gizmo-fill', 'overlay-gizmo-corners', 'overlay-gizmo-rotate'];

  let currentTool = 'select';
  let selectedDraftId = null;
  let selectedServerId = null;
  /** @type {{ coord: number[], handleIn: number[]|null, handleOut: number[]|null }[]} */
  let curveNodes = [];
  let curveDragging = false;
  let curveDragIndex = -1;
  let overlayPath = null;
  let historyStack = [];
  let historyIndex = -1;
  let applyingHistory = false;
  const EXISTING_HIT_LAYERS = ['existing-fill', 'existing-line-hit', 'existing-point'];
  const MAX_HISTORY = 60;

  const map = new maplibregl.Map({
    container: 'studio-map',
    style: {
      version: 8,
      sources: {
        osm: {
          type: 'raster',
          tiles: ['https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'],
          tileSize: 256,
          attribution: '© OSM © CARTO',
        },
        existing: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
        'curve-preview': { type: 'geojson', data: emptyFc() },
        'curve-handles': { type: 'geojson', data: emptyFc() },
        'overlay-gizmo': { type: 'geojson', data: emptyFc() },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#5a5a5a' } },
        { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-opacity': 0.7 } },
        {
          id: 'existing-fill',
          type: 'fill',
          source: 'existing',
          filter: ['==', ['geometry-type'], 'Polygon'],
          paint: { 'fill-color': '#00C1D5', 'fill-opacity': 0.35 },
        },
        {
          id: 'existing-fill-selected',
          type: 'fill',
          source: 'existing',
          filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'id'], '']],
          paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.45 },
        },
        {
          id: 'existing-line',
          type: 'line',
          source: 'existing',
          filter: ['==', ['geometry-type'], 'LineString'],
          paint: { 'line-color': '#fbbf24', 'line-width': 3 },
        },
        {
          id: 'existing-line-hit',
          type: 'line',
          source: 'existing',
          filter: ['==', ['geometry-type'], 'LineString'],
          paint: { 'line-color': '#fbbf24', 'line-width': 14, 'line-opacity': 0 },
        },
        {
          id: 'existing-line-selected',
          type: 'line',
          source: 'existing',
          filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'id'], '']],
          paint: { 'line-color': '#ef4444', 'line-width': 5 },
        },
        {
          id: 'existing-point',
          type: 'circle',
          source: 'existing',
          filter: ['==', ['geometry-type'], 'Point'],
          paint: { 'circle-radius': 5, 'circle-color': '#a78bfa' },
        },
        {
          id: 'existing-point-selected',
          type: 'circle',
          source: 'existing',
          filter: ['all', ['==', ['geometry-type'], 'Point'], ['==', ['get', 'id'], '']],
          paint: {
            'circle-radius': 8,
            'circle-color': '#ef4444',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2,
          },
        },
        {
          id: 'curve-preview-line',
          type: 'line',
          source: 'curve-preview',
          paint: {
            'line-color': '#fbb03b',
            'line-width': 2.5,
            'line-dasharray': [1.5, 1.5],
          },
        },
        {
          id: 'curve-handle-arms',
          type: 'line',
          source: 'curve-handles',
          filter: ['==', ['get', 'kind'], 'arm'],
          paint: { 'line-color': '#fbb03b', 'line-width': 1.25, 'line-opacity': 0.85 },
        },
        {
          id: 'curve-anchors',
          type: 'circle',
          source: 'curve-handles',
          filter: ['==', ['get', 'kind'], 'anchor'],
          paint: {
            'circle-radius': 5,
            'circle-color': '#fff',
            'circle-stroke-color': '#fbb03b',
            'circle-stroke-width': 2,
          },
        },
        {
          id: 'curve-knobs',
          type: 'circle',
          source: 'curve-handles',
          filter: ['==', ['get', 'kind'], 'knob'],
          paint: {
            'circle-radius': 4,
            'circle-color': '#fbb03b',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 1.5,
          },
        },
        {
          id: 'overlay-gizmo-fill',
          type: 'fill',
          source: 'overlay-gizmo',
          filter: ['==', ['get', 'kind'], 'frame'],
          paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.06 },
        },
        {
          id: 'overlay-gizmo-outline',
          type: 'line',
          source: 'overlay-gizmo',
          filter: ['==', ['get', 'kind'], 'frame'],
          paint: { 'line-color': '#38bdf8', 'line-width': 2, 'line-dasharray': [2, 1] },
        },
        {
          id: 'overlay-gizmo-rotate-arm',
          type: 'line',
          source: 'overlay-gizmo',
          filter: ['==', ['get', 'kind'], 'rotate-arm'],
          paint: { 'line-color': '#fbb03b', 'line-width': 1.5 },
        },
        {
          id: 'overlay-gizmo-corners',
          type: 'circle',
          source: 'overlay-gizmo',
          filter: ['==', ['get', 'kind'], 'corner'],
          paint: {
            'circle-radius': 6,
            'circle-color': '#fff',
            'circle-stroke-color': '#38bdf8',
            'circle-stroke-width': 2,
          },
        },
        {
          id: 'overlay-gizmo-rotate',
          type: 'circle',
          source: 'overlay-gizmo',
          filter: ['==', ['get', 'kind'], 'rotate'],
          paint: {
            'circle-radius': 7,
            'circle-color': '#fbb03b',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2,
          },
        },
      ],
    },
    center: [place.lng, place.lat],
    zoom: 17,
    pitch: 0,
    bearing: -87,
  });

  window.mapboxgl = maplibregl;

  const draw = new MapboxDraw({
    displayControlsDefault: false,
    controls: {},
    defaultMode: 'simple_select',
  });
  map.addControl(draw);

  function emptyFc() {
    return { type: 'FeatureCollection', features: [] };
  }

  function cloneNodes(nodes) {
    return JSON.parse(JSON.stringify(nodes));
  }

  function syncHistoryButtons() {
    undoBtn.disabled = historyIndex <= 0;
    redoBtn.disabled = historyIndex < 0 || historyIndex >= historyStack.length - 1;
  }

  function captureState() {
    return {
      curveNodes: cloneNodes(curveNodes),
      drawFc: draw.getAll(),
      selectedServerId,
      selectedDraftId,
      currentTool,
    };
  }

  function pushHistory() {
    if (applyingHistory) return;
    const snap = captureState();
    historyStack = historyStack.slice(0, historyIndex + 1);
    historyStack.push(snap);
    if (historyStack.length > MAX_HISTORY) {
      historyStack.shift();
    }
    historyIndex = historyStack.length - 1;
    syncHistoryButtons();
  }

  function applyState(snap) {
    applyingHistory = true;
    try {
      currentTool = snap.currentTool || currentTool;
      document.querySelectorAll('.studio-tools button').forEach((b) => {
        b.classList.toggle('active', b.dataset.tool === currentTool);
      });
      curveNodes = cloneNodes(snap.curveNodes || []);
      curveDragging = false;
      curveDragIndex = -1;
      draw.deleteAll();
      (snap.drawFc?.features || []).forEach((f) => {
        try { draw.add(f); } catch (_) {}
      });
      selectedServerId = snap.selectedServerId || null;
      selectedDraftId = snap.selectedDraftId || null;
      syncCurvePreview();
      applyExistingSelectionFilter();
      syncDeleteButton();
      updateMetricsFromState();
      if (currentTool === 'curve' || currentTool === 'select') {
        draw.changeMode('simple_select');
        map.getCanvas().style.cursor = currentTool === 'select' ? 'pointer' : 'crosshair';
      }
    } finally {
      applyingHistory = false;
      syncHistoryButtons();
    }
  }

  function undo() {
    if (historyIndex <= 0) return;
    historyIndex -= 1;
    applyState(historyStack[historyIndex]);
    helpEl.textContent = 'Undo.';
  }

  function redo() {
    if (historyIndex >= historyStack.length - 1) return;
    historyIndex += 1;
    applyState(historyStack[historyIndex]);
    helpEl.textContent = 'Redo.';
  }

  function deleteBtn() {
    return document.getElementById('studio-delete');
  }

  function syncDeleteButton() {
    const btn = deleteBtn();
    const has = !!(selectedServerId || selectedDraftId);
    btn.style.display = has ? 'inline-block' : 'none';
    btn.disabled = !has;
  }

  function clearSelection() {
    selectedServerId = null;
    selectedDraftId = null;
    try { draw.changeMode('simple_select'); } catch (_) {}
    applyExistingSelectionFilter();
    syncDeleteButton();
  }

  function applyExistingSelectionFilter() {
    const id = selectedServerId || '';
    const idFilter = ['==', ['get', 'id'], id];
    if (!map.getLayer('existing-fill-selected')) return;
    map.setFilter('existing-fill-selected', ['all', ['==', ['geometry-type'], 'Polygon'], idFilter]);
    map.setFilter('existing-line-selected', ['all', ['==', ['geometry-type'], 'LineString'], idFilter]);
    map.setFilter('existing-point-selected', ['all', ['==', ['geometry-type'], 'Point'], idFilter]);
  }

  function selectExistingFeature(feature) {
    const id = feature?.properties?.id || feature?.id;
    if (!id) return;
    selectedServerId = String(id);
    selectedDraftId = null;
    try { draw.changeMode('simple_select'); } catch (_) {}
    applyExistingSelectionFilter();
    syncDeleteButton();
    const title = feature.properties?.title || feature.properties?.type || id;
    helpEl.textContent = 'Selected: ' + title + ' — Delete selected or press Delete.';
    updateMetricsFromGeometry(feature.geometry);
  }

  async function deleteSelected() {
    if (selectedServerId) {
      if (!confirm('Delete this saved shape from the database?')) return;
      pushHistory();
      const res = await fetch(apiBase + '/features/' + encodeURIComponent(selectedServerId), {
        method: 'DELETE',
        headers: { 'X-CSRF-TOKEN': csrf, 'Accept': 'application/json' },
      });
      if (!res.ok) {
        alert('Delete failed.');
        return;
      }
      selectedServerId = null;
      await loadExisting();
      applyExistingSelectionFilter();
      syncDeleteButton();
      pushHistory();
      helpEl.textContent = 'Deleted.';
      return;
    }

    if (selectedDraftId) {
      pushHistory();
      draw.delete(selectedDraftId);
      selectedDraftId = null;
      syncDeleteButton();
      pushHistory();
      helpEl.textContent = 'Draft removed.';
      updateMetricsFromState();
      return;
    }

    const sel = draw.getSelected();
    const feat = sel.features[0];
    if (!feat) return;
    pushHistory();
    const serverId = feat.properties?.id;
    if (serverId) {
      if (!confirm('Delete this feature from the database?')) return;
      await fetch(apiBase + '/features/' + encodeURIComponent(serverId), {
        method: 'DELETE',
        headers: { 'X-CSRF-TOKEN': csrf, 'Accept': 'application/json' },
      });
      await loadExisting();
    }
    draw.delete(feat.id);
    selectedDraftId = null;
    syncDeleteButton();
    pushHistory();
  }

  function level() {
    return parseFloat(floorEl.value);
  }
  function floorId() {
    const opt = floorEl.selectedOptions[0];
    return opt ? opt.getAttribute('data-floor-id') : null;
  }
  function currentFloorMeta() {
    const id = floorId();
    return floorsPayload.find((f) => String(f.id) === String(id))
      || floorsPayload.find((f) => Number(f.level) === level())
      || null;
  }

  function eventLngLat(e) {
    return [e.lngLat.lng, e.lngLat.lat];
  }

  function wantsHandle(e) {
    const oe = e.originalEvent || e;
    return !!(oe.altKey || oe.metaKey);
  }

  function cubicPoint(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    return [
      uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
      uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
    ];
  }

  function mirror(anchor, handle) {
    return [2 * anchor[0] - handle[0], 2 * anchor[1] - handle[1]];
  }

  function haversineM(a, b) {
    const R = 6371000;
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(b[1] - a[1]);
    const dLng = toRad(b[0] - a[0]);
    const lat1 = toRad(a[1]);
    const lat2 = toRad(b[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function bearingDeg(a, b) {
    const φ1 = a[1] * Math.PI / 180;
    const φ2 = b[1] * Math.PI / 180;
    const Δλ = (b[0] - a[0]) * Math.PI / 180;
    const y = Math.sin(Δλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function angleBetweenBearings(b1, b2) {
    let d = Math.abs(b2 - b1) % 360;
    if (d > 180) d = 360 - d;
    return d;
  }

  function vecAngleDeg(from, to) {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
  }

  function handleBendDeg(anchor, handle, other) {
    if (!handle) return 0;
    const chord = vecAngleDeg(anchor, other);
    const arm = vecAngleDeg(anchor, handle);
    return angleBetweenBearings(chord, arm);
  }

  function pathLengthM(coords) {
    let sum = 0;
    for (let i = 0; i < coords.length - 1; i++) sum += haversineM(coords[i], coords[i + 1]);
    return sum;
  }

  function formatM(m) {
    if (m < 1) return (m * 100).toFixed(0) + ' cm';
    if (m < 100) return m.toFixed(1) + ' m';
    return m.toFixed(0) + ' m';
  }

  function tessellateNodes(nodes, steps) {
    if (!nodes.length) return [];
    if (nodes.length === 1) return [nodes[0].coord.slice()];
    const out = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const c1 = a.handleOut || a.coord;
      const c2 = b.handleIn || b.coord;
      const curved = a.handleOut || b.handleIn;
      if (!curved) {
        if (i === 0) out.push(a.coord.slice());
        out.push(b.coord.slice());
        continue;
      }
      for (let s = 0; s <= steps; s++) {
        if (i > 0 && s === 0) continue;
        out.push(cubicPoint(a.coord, c1, c2, b.coord, s / steps));
      }
    }
    return out;
  }

  function describeCurveNodes(nodes) {
    if (nodes.length < 2) {
      return { html: '<span class="muted">Add at least 2 anchors.</span>', tip: '' };
    }
    const lastA = nodes[nodes.length - 2];
    const lastB = nodes[nodes.length - 1];
    const curved = !!(lastA.handleOut || lastB.handleIn);
    const chordLen = haversineM(lastA.coord, lastB.coord);
    const tess = tessellateNodes([lastA, lastB], 20);
    const arcLen = pathLengthM(tess);
    const bearing = bearingDeg(lastA.coord, lastB.coord);
    const bendOut = handleBendDeg(lastA.coord, lastA.handleOut, lastB.coord);
    const bendIn = handleBendDeg(lastB.coord, lastB.handleIn, lastA.coord);
    const curveDeg = Math.max(bendOut, bendIn);
    let turn = null;
    if (nodes.length >= 3) {
      const prev = nodes[nodes.length - 3];
      turn = angleBetweenBearings(
        bearingDeg(prev.coord, lastA.coord),
        bearingDeg(lastA.coord, lastB.coord)
      );
    }
    const full = tessellateNodes(nodes, 12);
    const total = pathLengthM(full);
    const typeLabel = curved ? 'Curved' : 'Straight';
    const html = [
      '<div><strong>Last segment:</strong> ' + typeLabel + '</div>',
      '<div>Bearing: <strong>' + bearing.toFixed(1) + '°</strong> (from north)</div>',
      '<div>Chord: <strong>' + formatM(chordLen) + '</strong>' +
        (curved ? ' · Arc ≈ <strong>' + formatM(arcLen) + '</strong>' : '') + '</div>',
      curved
        ? '<div>Curve bend: <strong>' + curveDeg.toFixed(1) + '°</strong> from chord</div>'
        : '<div class="muted">No handles — segment is straight (0° bend)</div>',
      turn != null ? '<div>Turn at last vertex: <strong>' + turn.toFixed(1) + '°</strong></div>' : '',
      '<div>Path total: <strong>' + formatM(total) + '</strong> · ' + nodes.length + ' anchors</div>',
    ].join('');
    const tip = typeLabel + ' · ' + bearing.toFixed(0) + '° · ' +
      (curved ? ('bend ' + curveDeg.toFixed(0) + '° · ') : '') + formatM(curved ? arcLen : chordLen);
    return { html, tip };
  }

  function describeLineCoords(coords) {
    if (!coords || coords.length < 2) {
      return { html: '<span class="muted">Need 2+ points.</span>', tip: '' };
    }
    const a = coords[coords.length - 2];
    const b = coords[coords.length - 1];
    const bearing = bearingDeg(a, b);
    const seg = haversineM(a, b);
    const total = pathLengthM(coords);
    let turn = null;
    if (coords.length >= 3) {
      const p = coords[coords.length - 3];
      turn = angleBetweenBearings(bearingDeg(p, a), bearingDeg(a, b));
    }
    // Heuristic: consecutive bearings nearly equal → overall straight
    let maxTurn = 0;
    for (let i = 1; i < coords.length - 1; i++) {
      const t = angleBetweenBearings(
        bearingDeg(coords[i - 1], coords[i]),
        bearingDeg(coords[i], coords[i + 1])
      );
      if (t > maxTurn) maxTurn = t;
    }
    const overallStraight = maxTurn < 3;
    const html = [
      '<div><strong>Line:</strong> ' + (overallStraight ? 'Mostly straight' : 'Has bends') + '</div>',
      '<div>Last segment bearing: <strong>' + bearing.toFixed(1) + '°</strong></div>',
      '<div>Last segment: <strong>' + formatM(seg) + '</strong></div>',
      turn != null ? '<div>Turn at last vertex: <strong>' + turn.toFixed(1) + '°</strong></div>' : '',
      '<div>Max turn in path: <strong>' + maxTurn.toFixed(1) + '°</strong></div>',
      '<div>Path total: <strong>' + formatM(total) + '</strong></div>',
    ].join('');
    const tip = (overallStraight ? 'Straight' : 'Bent') + ' · ' + bearing.toFixed(0) + '° · ' + formatM(seg);
    return { html, tip };
  }

  function setMetrics(desc) {
    metricsEl.innerHTML = desc.html || '<span class="muted">—</span>';
    if (desc.tip) {
      tipEl.style.display = 'block';
      tipEl.textContent = desc.tip;
    } else {
      tipEl.style.display = 'none';
    }
  }

  function updateMetricsFromState() {
    if (currentTool === 'curve' && curveNodes.length) {
      setMetrics(describeCurveNodes(curveNodes));
      return;
    }
    const all = draw.getAll();
    const f = all.features[all.features.length - 1];
    if (f?.geometry) {
      updateMetricsFromGeometry(f.geometry);
      return;
    }
    setMetrics({ html: '<span class="muted">Draw a line or curve to see length, angle, and straight vs curved tips.</span>', tip: '' });
  }

  function updateMetricsFromGeometry(geometry) {
    if (!geometry) return;
    if (geometry.type === 'LineString') {
      setMetrics(describeLineCoords(geometry.coordinates));
    } else if (geometry.type === 'Polygon') {
      const ring = geometry.coordinates[0] || [];
      setMetrics(describeLineCoords(ring.slice(0, -1).concat(ring.length ? [ring[0]] : [])));
    } else {
      setMetrics({ html: '<span class="muted">Point selected.</span>', tip: '' });
    }
  }

  function syncCurvePreview() {
    const preview = map.getSource('curve-preview');
    const handles = map.getSource('curve-handles');
    if (!preview || !handles) return;

    if (currentTool !== 'curve' || !curveNodes.length) {
      preview.setData(emptyFc());
      handles.setData(emptyFc());
      if (currentTool === 'curve') updateMetricsFromState();
      return;
    }

    const coords = tessellateNodes(curveNodes, 16);
    const features = [];
    if (coords.length >= 2) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      });
    }
    preview.setData({ type: 'FeatureCollection', features });

    const hf = [];
    curveNodes.forEach((n, i) => {
      hf.push({
        type: 'Feature',
        properties: { kind: 'anchor', i },
        geometry: { type: 'Point', coordinates: n.coord },
      });
      if (n.handleIn) {
        hf.push({
          type: 'Feature',
          properties: { kind: 'arm', i },
          geometry: { type: 'LineString', coordinates: [n.coord, n.handleIn] },
        });
        hf.push({
          type: 'Feature',
          properties: { kind: 'knob', i, side: 'in' },
          geometry: { type: 'Point', coordinates: n.handleIn },
        });
      }
      if (n.handleOut) {
        hf.push({
          type: 'Feature',
          properties: { kind: 'arm', i },
          geometry: { type: 'LineString', coordinates: [n.coord, n.handleOut] },
        });
        hf.push({
          type: 'Feature',
          properties: { kind: 'knob', i, side: 'out' },
          geometry: { type: 'Point', coordinates: n.handleOut },
        });
      }
    });
    handles.setData({ type: 'FeatureCollection', features: hf });
    updateMetricsFromState();
  }

  function clearCurveDraft() {
    curveNodes = [];
    curveDragging = false;
    curveDragIndex = -1;
    syncCurvePreview();
  }

  function finishCurveIntoDraw() {
    if (curveNodes.length < 2) {
      helpEl.textContent = 'Need at least 2 points. Click anchors, or Alt+drag for handles.';
      return false;
    }
    pushHistory();
    const coordinates = tessellateNodes(curveNodes, 12);
    draw.deleteAll();
    draw.add({
      type: 'Feature',
      properties: { studio_curve: true },
      geometry: { type: 'LineString', coordinates },
    });
    clearCurveDraft();
    pushHistory();
    helpEl.textContent = 'Curve ready — click Save drawing to store it.';
    updateMetricsFromState();
    return true;
  }

  function cloneCorners(corners) {
    return corners.map((c) => [c[0], c[1]]);
  }

  function overlayCenter(corners) {
    const n = corners.length || 1;
    let x = 0, y = 0;
    corners.forEach((c) => { x += c[0]; y += c[1]; });
    return [x / n, y / n];
  }

  function rotatePoint(p, center, angleRad) {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const dx = p[0] - center[0];
    const dy = p[1] - center[1];
    return [
      center[0] + dx * cos - dy * sin,
      center[1] + dx * sin + dy * cos,
    ];
  }

  function angleAt(p, center) {
    return Math.atan2(p[0] - center[0], p[1] - center[1]);
  }

  function rotateHandlePos(corners) {
    const tl = corners[0];
    const tr = corners[1];
    const mid = [(tl[0] + tr[0]) / 2, (tl[1] + tr[1]) / 2];
    const center = overlayCenter(corners);
    const vx = mid[0] - center[0];
    const vy = mid[1] - center[1];
    const len = Math.hypot(vx, vy) || 1;
    // Push outward from center past the top edge
    const scale = 1.18;
    return [center[0] + vx * scale, center[1] + vy * scale];
  }

  function defaultOverlayCoordinates() {
    const floor = currentFloorMeta();
    const anchors = floor?.anchors;
    if (!overlayUseViewBounds && Array.isArray(anchors) && anchors.length >= 4) {
      const nw = anchors[0];
      const ne = anchors[1];
      const sw = anchors[2];
      const se = anchors[3];
      if (nw?.lng != null && ne?.lng != null && sw?.lng != null && se?.lng != null) {
        return [
          [nw.lng, nw.lat],
          [ne.lng, ne.lat],
          [se.lng, se.lat],
          [sw.lng, sw.lat],
        ];
      }
    }

    const b = map.getBounds();
    const west = b.getWest();
    const east = b.getEast();
    const north = b.getNorth();
    const south = b.getSouth();
    const mx = (east - west) * 0.08;
    const my = (north - south) * 0.08;
    return [
      [west + mx, north - my],
      [east - mx, north - my],
      [east - mx, south + my],
      [west + mx, south + my],
    ];
  }

  function syncOverlayGizmo() {
    const src = map.getSource('overlay-gizmo');
    if (!src) return;
    if (!overlayCorners || !overlayAdjusting) {
      src.setData(emptyFc());
      return;
    }
    const c = overlayCorners;
    const rot = rotateHandlePos(c);
    const midTop = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
    const features = [
      {
        type: 'Feature',
        properties: { kind: 'frame' },
        geometry: {
          type: 'Polygon',
          coordinates: [[c[0], c[1], c[2], c[3], c[0]]],
        },
      },
      {
        type: 'Feature',
        properties: { kind: 'rotate-arm' },
        geometry: { type: 'LineString', coordinates: [midTop, rot] },
      },
      {
        type: 'Feature',
        properties: { kind: 'rotate' },
        geometry: { type: 'Point', coordinates: rot },
      },
    ];
    c.forEach((pt, i) => {
      features.push({
        type: 'Feature',
        properties: { kind: 'corner', index: i },
        geometry: { type: 'Point', coordinates: pt },
      });
    });
    src.setData({ type: 'FeatureCollection', features });
  }

  function applyOverlayCorners(corners) {
    overlayCorners = cloneCorners(corners);
    const src = map.getSource('trace-overlay');
    if (src && typeof src.setCoordinates === 'function') {
      src.setCoordinates(overlayCorners);
    }
    syncOverlayGizmo();
  }

  function setOverlayAdjusting(on) {
    overlayAdjusting = !!on && !!overlayCorners;
    overlayEditBtn.classList.toggle('active', overlayAdjusting);
    overlayEditBtn.disabled = !overlayCorners;
    syncOverlayGizmo();
    if (overlayAdjusting) {
      map.getCanvas().style.cursor = 'move';
      helpEl.textContent = 'Adjust overlay: drag image to move · corners to resize · orange knob to rotate.';
      // Leave draw tools alone but prefer select mode so clicks don't start polygons
      try { draw.changeMode('simple_select'); } catch (_) {}
    } else if (overlayCorners) {
      map.getCanvas().style.cursor = '';
      helpEl.textContent = 'Overlay locked. Click Adjust overlay to move / resize / rotate.';
    }
  }

  function setOverlayOpacity(pct) {
    const o = Number(pct) / 100;
    overlayOpacityLabel.textContent = Math.round(pct) + '%';
    if (map.getLayer('trace-overlay')) {
      map.setPaintProperty('trace-overlay', 'raster-opacity', o);
    }
  }

  function removeOverlayLayers() {
    if (map.getLayer('trace-overlay')) map.removeLayer('trace-overlay');
    if (map.getSource('trace-overlay')) map.removeSource('trace-overlay');
    overlayCorners = null;
    overlayDrag = null;
    setOverlayAdjusting(false);
    const gizmo = map.getSource('overlay-gizmo');
    if (gizmo) gizmo.setData(emptyFc());
  }

  async function destroyOverlayOnServer() {
    if (!overlayPath) return;
    try {
      const qs = '?path=' + encodeURIComponent(overlayPath);
      await fetch(apiBase + '/overlay' + qs, {
        method: 'DELETE',
        headers: {
          'Accept': 'application/json',
          'X-CSRF-TOKEN': csrf,
        },
      });
    } catch (_) {}
    overlayPath = null;
  }

  async function clearOverlay(deleteServer) {
    removeOverlayLayers();
    overlayRemoveBtn.disabled = true;
    overlayFitBtn.disabled = true;
    overlayEditBtn.disabled = true;
    overlayFileEl.value = '';
    if (deleteServer) await destroyOverlayOnServer();
    else overlayPath = null;
  }

  function showOverlay(url) {
    removeOverlayLayers();
    const srcUrl = (typeof url === 'string' && url.startsWith('http') && overlayPath)
      ? ('/storage/' + overlayPath)
      : url;

    const coords = defaultOverlayCoordinates();
    overlayCorners = cloneCorners(coords);

    map.addSource('trace-overlay', {
      type: 'image',
      url: srcUrl,
      coordinates: overlayCorners,
    });

    const before = map.getLayer('existing-fill') ? 'existing-fill' : undefined;
    map.addLayer({
      id: 'trace-overlay',
      type: 'raster',
      source: 'trace-overlay',
      paint: { 'raster-opacity': Number(overlayOpacityEl.value) / 100 },
    }, before);

    overlayRemoveBtn.disabled = false;
    overlayFitBtn.disabled = false;
    overlayEditBtn.disabled = false;
    setOverlayAdjusting(true);
  }

  function refreshOverlayBounds() {
    if (!map.getSource('trace-overlay')) return;
    applyOverlayCorners(defaultOverlayCoordinates());
  }

  function fitOverlayToView() {
    overlayUseViewBounds = true;
    refreshOverlayBounds();
    setOverlayAdjusting(true);
    helpEl.textContent = 'Overlay fitted to view. Drag / resize / rotate as needed.';
  }

  function hitOverlayGizmo(point) {
    if (!overlayAdjusting || !overlayCorners) return null;
    const hits = map.queryRenderedFeatures(point, { layers: OVERLAY_GIZMO_LAYERS });
    if (!hits.length) return null;
    // Prefer rotate, then corner, then fill
    const rot = hits.find((h) => h.properties?.kind === 'rotate');
    if (rot) return { mode: 'rotate' };
    const corner = hits.find((h) => h.properties?.kind === 'corner');
    if (corner) return { mode: 'resize', cornerIndex: Number(corner.properties.index) };
    const frame = hits.find((h) => h.properties?.kind === 'frame');
    if (frame) return { mode: 'move' };
    return null;
  }

  function beginOverlayDrag(e, hit) {
    const startLngLat = eventLngLat(e);
    const startCorners = cloneCorners(overlayCorners);
    const center = overlayCenter(startCorners);
    overlayDrag = {
      mode: hit.mode,
      cornerIndex: hit.cornerIndex,
      startLngLat,
      startCorners,
      center,
      startAngle: angleAt(startLngLat, center),
      startDist: hit.mode === 'resize'
        ? Math.hypot(startCorners[hit.cornerIndex][0] - center[0], startCorners[hit.cornerIndex][1] - center[1])
        : 0,
    };
    map.dragPan.disable();
    e.preventDefault();
  }

  function updateOverlayDrag(e) {
    if (!overlayDrag || !overlayCorners) return;
    const cur = eventLngLat(e);
    const { mode, startLngLat, startCorners, center, startAngle, startDist, cornerIndex } = overlayDrag;

    if (mode === 'move') {
      const dLng = cur[0] - startLngLat[0];
      const dLat = cur[1] - startLngLat[1];
      applyOverlayCorners(startCorners.map((c) => [c[0] + dLng, c[1] + dLat]));
      return;
    }

    if (mode === 'resize') {
      const dist = Math.hypot(cur[0] - center[0], cur[1] - center[1]);
      const scale = startDist > 1e-12 ? dist / startDist : 1;
      const clamped = Math.max(0.05, Math.min(20, scale));
      applyOverlayCorners(startCorners.map((c) => [
        center[0] + (c[0] - center[0]) * clamped,
        center[1] + (c[1] - center[1]) * clamped,
      ]));
      return;
    }

    if (mode === 'rotate') {
      const ang = angleAt(cur, center);
      const delta = ang - startAngle;
      applyOverlayCorners(startCorners.map((c) => rotatePoint(c, center, delta)));
    }
  }

  function endOverlayDrag() {
    if (!overlayDrag) return;
    overlayDrag = null;
    map.dragPan.enable();
  }

  async function loadExisting() {
    const res = await fetch(apiBase + '/features?placed_only=1&level=' + encodeURIComponent(level()), {
      headers: { 'Accept': 'application/json' },
    });
    const fc = await res.json();
    map.getSource('existing').setData(fc);
    applyExistingSelectionFilter();
  }

  function setTool(tool) {
    currentTool = tool;
    document.querySelectorAll('.studio-tools button').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === tool);
    });
    clearCurveDraft();
    draw.deleteAll();
    clearSelection();
    updateMetricsFromState();

    // Drawing tools need free clicks — pause overlay adjust
    if (tool !== 'select' && overlayAdjusting) {
      setOverlayAdjusting(false);
    }

    if (tool === 'select') {
      draw.changeMode('simple_select');
      map.getCanvas().style.cursor = overlayAdjusting ? 'move' : 'pointer';
      helpEl.textContent = overlayAdjusting
        ? 'Adjust overlay mode on. Toggle Adjust overlay off to select saved shapes.'
        : 'Click a saved shape to select, then Delete.';
      return;
    }

    if (tool === 'curve') {
      draw.changeMode('simple_select');
      map.getCanvas().style.cursor = 'crosshair';
      helpEl.textContent = 'Curve: Alt+drag = curve, click = straight next segment. Enter to finish.';
      return;
    }

    map.getCanvas().style.cursor = '';
    const modes = {
      point: 'draw_point',
      polygon: 'draw_polygon',
      line: 'draw_line_string',
    };
    draw.changeMode(modes[tool] || 'simple_select');
    helpEl.textContent = {
      point: 'Click to place a POI point, then Save.',
      polygon: 'Click corners for a shop polygon, then Save.',
      line: 'Click along a walkway, double-click to finish, then Save.',
    }[tool];
  }

  document.querySelectorAll('.studio-tools button').forEach((b) => {
    b.addEventListener('click', () => {
      pushHistory();
      setTool(b.dataset.tool);
      pushHistory();
    });
  });

  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);

  floorEl.addEventListener('change', () => {
    draw.deleteAll();
    clearCurveDraft();
    clearSelection();
    loadExisting();
    refreshOverlayBounds();
  });

  map.on('draw.selectionchange', (e) => {
    const feat = e.features[0];
    if (feat) {
      selectedDraftId = feat.id ?? null;
      selectedServerId = null;
      applyExistingSelectionFilter();
      updateMetricsFromGeometry(feat.geometry);
    } else if (!selectedServerId) {
      selectedDraftId = null;
    }
    syncDeleteButton();
  });

  map.on('draw.create', () => {
    if (!applyingHistory) pushHistory();
    updateMetricsFromState();
  });
  map.on('draw.update', () => updateMetricsFromState());

  map.on('click', (e) => {
    if (currentTool !== 'select') return;
    if (overlayAdjusting) return;
    const hits = map.queryRenderedFeatures(e.point, { layers: EXISTING_HIT_LAYERS });
    if (hits.length) {
      selectExistingFeature(hits[0]);
      return;
    }
    clearSelection();
    helpEl.textContent = 'Nothing selected. Click a saved shape or line.';
  });

  map.on('mousedown', (e) => {
    if (e.originalEvent.button !== 0) return;

    if (overlayAdjusting && overlayCorners) {
      const hit = hitOverlayGizmo(e.point);
      if (hit) {
        beginOverlayDrag(e, hit);
        return;
      }
    }

    if (currentTool !== 'curve') return;
    e.preventDefault();

    const coord = eventLngLat(e);
    if (!curveDragging) pushHistory();
    if (wantsHandle(e)) {
      // Curved node: pull handles (in + out, mirrored while dragging)
      curveNodes.push({
        coord: coord.slice(),
        handleIn: null,
        handleOut: coord.slice(),
      });
      curveDragging = true;
      curveDragIndex = curveNodes.length - 1;
      map.dragPan.disable();
    } else {
      // Straight corner. If the previous node was a mid curve point (2+ nodes already),
      // drop its outgoing handle so the NEW segment is straight while the previous curve stays.
      if (curveNodes.length >= 2) {
        const prev = curveNodes[curveNodes.length - 1];
        if (prev.handleOut) prev.handleOut = null;
      }
      curveNodes.push({ coord: coord.slice(), handleIn: null, handleOut: null });
      curveDragging = false;
      curveDragIndex = -1;
      pushHistory();
    }
    syncCurvePreview();
  });

  map.on('mousemove', (e) => {
    tipEl.style.left = e.point.x + 'px';
    tipEl.style.top = e.point.y + 'px';

    if (overlayDrag) {
      updateOverlayDrag(e);
      return;
    }

    if (overlayAdjusting && overlayCorners) {
      const hit = hitOverlayGizmo(e.point);
      if (hit?.mode === 'rotate') map.getCanvas().style.cursor = 'grab';
      else if (hit?.mode === 'resize') map.getCanvas().style.cursor = 'nwse-resize';
      else if (hit?.mode === 'move') map.getCanvas().style.cursor = 'move';
      else map.getCanvas().style.cursor = 'default';
    }

    if (currentTool !== 'curve' || !curveDragging || curveDragIndex < 0) return;
    const node = curveNodes[curveDragIndex];
    if (!node) return;
    const handle = eventLngLat(e);
    node.handleOut = handle;
    node.handleIn = mirror(node.coord, handle);
    syncCurvePreview();
  });

  map.on('mouseup', () => {
    if (overlayDrag) {
      endOverlayDrag();
      return;
    }
    if (!curveDragging) return;
    curveDragging = false;
    curveDragIndex = -1;
    map.dragPan.enable();
    pushHistory();
  });

  map.on('mouseleave', () => {
    if (overlayDrag) endOverlayDrag();
  });

  map.on('dblclick', (e) => {
    if (currentTool !== 'curve') return;
    e.preventDefault();
    if (curveNodes.length > 2) curveNodes.pop();
    finishCurveIntoDraw();
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      redo();
      return;
    }

    if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedServerId || selectedDraftId)) {
      e.preventDefault();
      deleteSelected();
      return;
    }

    if (currentTool !== 'curve') return;
    if (e.key === 'Enter') {
      e.preventDefault();
      finishCurveIntoDraw();
    }
    if (e.key === 'Escape') {
      pushHistory();
      clearCurveDraft();
      pushHistory();
      helpEl.textContent = 'Curve draft cleared.';
    }
    if ((e.key === 'Backspace' || e.key === 'Delete') && curveNodes.length) {
      e.preventDefault();
      pushHistory();
      curveNodes.pop();
      syncCurvePreview();
      pushHistory();
    }
  });

  function featureTypeForTool() {
    if (currentTool === 'point') return 'poi';
    if (currentTool === 'line' || currentTool === 'curve') return 'path-network';
    return 'shop';
  }

  overlayOpacityEl.addEventListener('input', () => setOverlayOpacity(overlayOpacityEl.value));
  overlayRemoveBtn.addEventListener('click', () => clearOverlay(true));
  overlayFitBtn.addEventListener('click', fitOverlayToView);
  overlayEditBtn.addEventListener('click', () => {
    if (!overlayCorners) return;
    setOverlayAdjusting(!overlayAdjusting);
  });

  overlayFileEl.addEventListener('change', async () => {
    const file = overlayFileEl.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    const res = await fetch(apiBase + '/overlay', {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf },
      body: fd,
    });
    if (!res.ok) {
      alert('Overlay upload failed.');
      return;
    }
    const data = await res.json();
    overlayPath = data.path;
    overlayUseViewBounds = true;
    showOverlay(data.url_path || data.url);
    map.once('idle', () => {
      if (overlayCorners) applyOverlayCorners(overlayCorners);
    });
    helpEl.textContent = 'Overlay ready — drag to move, corners to resize, orange knob to rotate. Turn off Adjust overlay when done, then draw.';
  });

  document.getElementById('studio-save').addEventListener('click', async () => {
    if (currentTool === 'curve' && curveNodes.length >= 2) {
      finishCurveIntoDraw();
    }

    const all = draw.getAll();
    if (!all.features.length) {
      alert(currentTool === 'curve'
        ? 'Draw a curve first (Alt+drag for handles), finish with Enter, then Save.'
        : 'Draw something first.');
      return;
    }
    const f = all.features[all.features.length - 1];
    const geometry = f.geometry;

    const type = featureTypeForTool();
    let x = null, y = null;
    if (geometry.type === 'Point') {
      x = geometry.coordinates[0];
      y = geometry.coordinates[1];
    } else if (geometry.type === 'Polygon') {
      const ring = geometry.coordinates[0];
      const n = ring.length - 1;
      let sx = 0, sy = 0;
      for (let i = 0; i < n; i++) { sx += ring[i][0]; sy += ring[i][1]; }
      x = sx / n; y = sy / n;
    } else if (geometry.type === 'LineString' && geometry.coordinates.length) {
      const mid = geometry.coordinates[Math.floor(geometry.coordinates.length / 2)];
      x = mid[0]; y = mid[1];
    }

    const body = {
      type,
      class: type === 'path-network' ? 'path' : null,
      level: level(),
      floor_id: floorId(),
      store_id: storeEl.value || null,
      title: titleEl.value || null,
      x, y,
      geometry,
      placement_status: 'placed',
    };

    const res = await fetch(apiBase + '/features', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'X-CSRF-TOKEN': csrf,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert('Save failed: ' + JSON.stringify(err));
      return;
    }
    draw.deleteAll();
    clearCurveDraft();
    titleEl.value = '';
    await clearOverlay(true);
    await loadExisting();
    pushHistory();
    helpEl.textContent = 'Saved. Trace overlay deleted. Draw another or change floor.';
  });

  document.getElementById('studio-clear').addEventListener('click', () => {
    pushHistory();
    draw.deleteAll();
    clearCurveDraft();
    clearSelection();
    pushHistory();
    updateMetricsFromState();
  });

  document.getElementById('studio-delete').addEventListener('click', () => {
    deleteSelected();
  });

  map.on('load', () => {
    setTool('select');
    loadExisting();
    pushHistory();
    syncHistoryButtons();
  });
})();
</script>
@endsection
