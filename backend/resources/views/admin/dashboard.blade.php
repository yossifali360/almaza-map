@extends('admin.layout')

@section('title', 'Dashboard')

@section('content')
<h1>Dashboard</h1>
<div class="card grid">
    <div class="stat"><strong>{{ $places }}</strong><span>Places</span></div>
    <div class="stat"><strong>{{ $floors }}</strong><span>Floors</span></div>
    <div class="stat"><strong>{{ $amenities }}</strong><span>Amenities</span></div>
    <div class="stat"><strong>{{ $features }}</strong><span>Features</span></div>
    <div class="stat"><strong>{{ $imports }}</strong><span>DXF imports</span></div>
</div>

<div class="card">
    <h2 style="margin-top:0;font-size:1.1rem">Seed from static files</h2>
    <p class="muted">Loads <code>public/data</code> (places, floors, amenities, features.geojson) into the database.</p>
    <form method="post" action="{{ route('admin.seed') }}" onsubmit="return confirm('Seed / refresh from static data?')">
        @csrf
        <button class="btn" type="submit">Run seed</button>
    </form>
</div>

<div class="card">
    <p class="muted" style="margin:0">Public API base: <code>/api/v1</code> — Map app should proxy to this server.</p>
</div>
@endsection
