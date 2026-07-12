@extends('admin.layout')
@section('title', $floor->exists ? 'Edit floor' : 'New floor')
@section('content')
<h1>{{ $floor->exists ? 'Edit floor' : 'New floor' }}</h1>
<div class="card">
    <form method="post" action="{{ $floor->exists ? route('admin.floors.update', $floor) : route('admin.floors.store') }}">
        @csrf
        @if($floor->exists) @method('PUT') @endif
        @unless($floor->exists)
            <label>ID (optional)</label>
            <input name="id" value="{{ old('id') }}">
        @endunless
        <label>Place</label>
        <select name="place_id" required>
            @foreach($places as $p)
                <option value="{{ $p->id }}" @selected(old('place_id', $floor->place_id) == $p->id)>{{ $p->name }}</option>
            @endforeach
        </select>
        <div class="row">
            <div>
                <label>Name</label>
                <input name="name" value="{{ old('name', $floor->name) }}" required>
            </div>
            <div>
                <label>Level</label>
                <input name="level" type="number" step="any" value="{{ old('level', $floor->level) }}" required>
            </div>
        </div>
        <label>Floorplan image URL</label>
        <input name="floorplan_image_url" value="{{ old('floorplan_image_url', $floor->floorplan_image_url) }}">
        <label>Anchors JSON (4 corners: NW, NE, SW, SE)</label>
        <textarea name="anchors_json">{{ old('anchors_json', $floor->anchors ? json_encode($floor->anchors, JSON_PRETTY_PRINT) : '') }}</textarea>
        <label>Metadata JSON</label>
        <textarea name="metadata_json">{{ old('metadata_json', $floor->metadata ? json_encode($floor->metadata, JSON_PRETTY_PRINT) : '') }}</textarea>
        <button class="btn" type="submit">Save</button>
        <a class="btn secondary" href="{{ route('admin.floors.index') }}">Cancel</a>
    </form>
</div>
@endsection
