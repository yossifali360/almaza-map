@extends('admin.layout')
@section('title', $feature->exists ? 'Edit feature' : 'New feature')
@section('content')
<h1>{{ $feature->exists ? 'Edit feature' : 'New feature' }}</h1>
<p class="muted">X = longitude, Y = latitude, Z = floor level. Prefer <a href="{{ route('admin.studio') }}">Map Studio</a> to draw on the map.</p>
<div class="card">
    <form method="post" action="{{ $feature->exists ? route('admin.features.update', $feature) : route('admin.features.store') }}">
        @csrf
        @if($feature->exists) @method('PUT') @endif
        @unless($feature->exists)
            <label>ID (optional)</label>
            <input name="id" value="{{ old('id') }}">
        @endunless
        <div class="row">
            <div>
                <label>Type</label>
                <select name="type" required>
                    @foreach($featureTypes as $t)
                        <option value="{{ $t }}" @selected(old('type', $feature->type) === $t)>{{ $t }}</option>
                    @endforeach
                </select>
            </div>
            <div>
                <label>Z — Level</label>
                <input name="level" type="number" step="any" value="{{ old('level', $feature->level) }}">
            </div>
            <div>
                <label>Floor</label>
                <select name="floor_id">
                    <option value="">—</option>
                    @foreach($floors as $fl)
                        <option value="{{ $fl->id }}" @selected(old('floor_id', $feature->floor_id) == $fl->id)>{{ $fl->name }} ({{ $fl->level }})</option>
                    @endforeach
                </select>
            </div>
        </div>
        <label>Store (Group → Store)</label>
        <select name="store_id">
            <option value="">—</option>
            @foreach($stores as $s)
                <option value="{{ $s->id }}" @selected(old('store_id', $feature->store_id) == $s->id)>
                    {{ $s->group?->name }} — {{ $s->name }}
                </option>
            @endforeach
        </select>
        <div class="row">
            <div>
                <label>X — Longitude</label>
                <input name="x" type="number" step="any" value="{{ old('x', $feature->x) }}" placeholder="31.365…">
            </div>
            <div>
                <label>Y — Latitude</label>
                <input name="y" type="number" step="any" value="{{ old('y', $feature->y) }}" placeholder="30.081…">
            </div>
            <div>
                <label>Placement</label>
                <select name="placement_status">
                    <option value="unplaced" @selected(old('placement_status', $feature->placement_status ?? 'unplaced') === 'unplaced')>unplaced (blank)</option>
                    <option value="placed" @selected(old('placement_status', $feature->placement_status) === 'placed')>placed</option>
                </select>
            </div>
        </div>
        <label>Title</label>
        <input name="title" value="{{ old('title', $feature->title) }}">
        <label>Amenity</label>
        <select name="amenity_id">
            <option value="">—</option>
            @foreach($amenities as $a)
                <option value="{{ $a->id }}" @selected(old('amenity_id', $feature->amenity_id) == $a->id)>{{ $a->title }}</option>
            @endforeach
        </select>
        <div class="row">
            <div>
                <label>Usecase</label>
                <input name="usecase" value="{{ old('usecase', $feature->usecase) }}">
            </div>
            <div>
                <label>Visibility</label>
                <input name="visibility" value="{{ old('visibility', $feature->visibility) }}">
            </div>
            <div>
                <label>Class</label>
                <input name="class" value="{{ old('class', $feature->class) }}" placeholder="path for ways">
            </div>
        </div>
        <label>Title i18n JSON</label>
        <textarea name="title_i18n_json">{{ old('title_i18n_json', $feature->title_i18n ? json_encode($feature->title_i18n, JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE) : '') }}</textarea>
        <label>Geometry JSON (GeoJSON) — required for polygons/ways; optional for points if X/Y set</label>
        <textarea name="geometry_json">{{ old('geometry_json', $feature->geometry ? json_encode($feature->geometry, JSON_PRETTY_PRINT) : '') }}</textarea>
        <label>Metadata JSON</label>
        <textarea name="metadata_json">{{ old('metadata_json', $feature->metadata ? json_encode($feature->metadata, JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE) : '') }}</textarea>
        <button class="btn" type="submit">Save</button>
        <a class="btn secondary" href="{{ route('admin.features.index') }}">Cancel</a>
    </form>
</div>
@endsection
