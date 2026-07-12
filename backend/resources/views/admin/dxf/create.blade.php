@extends('admin.layout')
@section('title', 'Upload DXF')
@section('content')
<h1>Upload DXF</h1>
<div class="card">
    <p class="muted">Export from AutoCAD as <strong>DXF</strong> (ASCII). Map each CAD layer to a feature type on the next step.</p>
    <form method="post" action="{{ route('admin.dxf.store') }}" enctype="multipart/form-data">
        @csrf
        <label>DXF file</label>
        <input type="file" name="dxf" accept=".dxf" required>
        <label>Floor</label>
        <select name="floor_id">
            <option value="">—</option>
            @foreach($floors as $fl)
                <option value="{{ $fl->id }}">{{ $fl->name }} (level {{ $fl->level }})</option>
            @endforeach
        </select>
        <label>Level override (optional)</label>
        <input type="number" step="any" name="level" placeholder="uses floor level if empty">
        <button class="btn" type="submit">Upload &amp; preview</button>
    </form>
</div>
@endsection
