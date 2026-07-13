@extends('admin.layout')
@section('title', 'Map DXF layers')
@section('content')
<h1>Map layers — {{ $import->filename }}</h1>
<div class="card">
    <p class="muted">
        Entities: {{ $import->preview['entity_count'] ?? 0 }}
        @if(!empty($import->preview['extents']))
            · CAD extents X {{ number_format($import->preview['extents']['min_x'], 2) }}…{{ number_format($import->preview['extents']['max_x'], 2) }},
            Y {{ number_format($import->preview['extents']['min_y'], 2) }}…{{ number_format($import->preview['extents']['max_y'], 2) }}
        @endif
    </p>
    <form method="post" action="{{ route('admin.dxf.commit', $import) }}">
        @csrf
        <h2 style="font-size:1.05rem">Layer → feature type</h2>
        <table>
            <thead><tr><th>Layer</th><th>Entities</th><th>Map to</th></tr></thead>
            <tbody>
            @foreach(($import->preview['layers'] ?? []) as $layer)
                <tr>
                    <td><code>{{ $layer }}</code></td>
                    <td>{{ $import->preview['counts_by_layer'][$layer] ?? 0 }}</td>
                    <td>
                        <select name="layer_mapping[{{ $layer }}]">
                            @foreach($featureTypes as $t)
                                <option value="{{ $t }}" @selected($t === (str_contains(strtolower($layer), 'shop') ? 'shop' : (str_contains(strtolower($layer), 'path') ? 'path-network' : 'skip')))>
                                    {{ $t }}
                                </option>
                            @endforeach
                        </select>
                    </td>
                </tr>
            @endforeach
            </tbody>
        </table>

        <h2 style="font-size:1.05rem;margin-top:1.5rem">Georeference</h2>
        <label>Mode</label>
        <select name="geo_mode" id="geo_mode">
            <option value="blank" selected>blank (unplaced drafts — place later in Map Studio)</option>
            <option value="anchors" @selected($floor && $floor->anchors)>anchors (use floor corner anchors)</option>
            <option value="origin_scale">origin + scale + rotation</option>
        </select>

        <div id="origin_fields" class="row" style="margin-top:0.5rem">
            <div><label>CAD origin X</label><input name="origin_x" type="number" step="any" value="{{ $import->preview['extents']['min_x'] ?? 0 }}"></div>
            <div><label>CAD origin Y</label><input name="origin_y" type="number" step="any" value="{{ $import->preview['extents']['min_y'] ?? 0 }}"></div>
            <div><label>Origin lng</label><input name="origin_lng" type="number" step="any" value="{{ $defaultOrigin['lng'] }}"></div>
            <div><label>Origin lat</label><input name="origin_lat" type="number" step="any" value="{{ $defaultOrigin['lat'] }}"></div>
            <div><label>Meters per CAD unit</label><input name="meters_per_unit" type="number" step="any" value="1"></div>
            <div><label>Rotation deg</label><input name="rotation_deg" type="number" step="any" value="0"></div>
        </div>
        <p class="muted"><strong>blank</strong> stores CAD points only; admin places X/Y/Z (lng/lat/level) in Features or Map Studio. Anchors / origin_scale still auto-place.</p>
        @if($floor && $floor->anchors)
            <p class="muted">Anchors mode stretches the CAD bounding box onto floor anchors (NW, NE, SW, SE).</p>
        @else
            <p class="muted">This floor has no anchors — use blank or origin_scale, or set anchors on the floor first.</p>
        @endif

        <button class="btn" type="submit">Import features</button>
        <a class="btn secondary" href="{{ route('admin.dxf.index') }}">Cancel</a>
    </form>
</div>
@endsection
