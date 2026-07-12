@extends('admin.layout')
@section('title', 'Import GeoJSON / CSV')
@section('content')
<h1>Import map data</h1>

<div class="card">
    <h2 style="margin-top:0;font-size:1.1rem">Client-friendly formats (recommended)</h2>
    <p class="muted">
        Any client can deliver <strong>GeoJSON</strong> (shops / paths / POIs with real lng/lat) or a simple <strong>CSV</strong> for points.
        No AutoCAD required. Coordinates must be <code>[longitude, latitude]</code> in WGS84.
    </p>
    <p>
        <a class="btn secondary" href="{{ route('admin.geojson.template') }}">Download GeoJSON template</a>
        <a class="btn secondary" href="{{ route('admin.geojson.template_csv') }}">Download CSV template</a>
    </p>
</div>

<div class="card">
    <form method="post" action="{{ route('admin.geojson.store') }}" enctype="multipart/form-data">
        @csrf
        <label>File (.geojson / .json / .csv)</label>
        <input type="file" name="file" accept=".geojson,.json,.csv" required>

        <label>Default floor (optional — used if feature has no floor_id)</label>
        <select name="floor_id">
            <option value="">—</option>
            @foreach($floors as $fl)
                <option value="{{ $fl->id }}">{{ $fl->name }} (level {{ $fl->level }})</option>
            @endforeach
        </select>

        <label>Default level (optional)</label>
        <input type="number" step="any" name="level" placeholder="e.g. 0">

        <label style="display:flex;align-items:center;gap:0.5rem;margin-top:1rem">
            <input type="checkbox" name="upsert" value="1" checked style="width:auto">
            Update existing features when IDs match (GeoJSON only)
        </label>

        <button class="btn" type="submit">Import</button>
    </form>
</div>

<div class="card">
    <h2 style="font-size:1.05rem;margin-top:0">Required GeoJSON properties</h2>
    <ul class="muted">
        <li><code>type</code> — shop, dining, poi, path-network, facilities, …</li>
        <li><code>level</code> — floor number (0, 1, -1, …)</li>
        <li><code>title</code> — optional display name</li>
        <li><code>title_i18n</code> — optional <code>{"en":"...","ar":"..."}</code></li>
        <li>Geometry: Polygon / MultiPolygon / LineString / Point with <strong>lng, lat</strong></li>
    </ul>
    <p class="muted" style="margin-bottom:0">
        CAD users can still use <a href="{{ route('admin.dxf.create') }}">DXF import</a> (advanced). Prefer converting CAD → GeoJSON once, then share GeoJSON with clients.
    </p>
</div>
@endsection
