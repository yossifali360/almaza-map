@extends('admin.layout')
@section('title', 'Features')
@section('content')
<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
    <h1>Features</h1>
    <div style="display:flex;gap:0.5rem">
        <a class="btn secondary" href="{{ route('admin.studio') }}">Map Studio</a>
        <a class="btn" href="{{ route('admin.features.create') }}">New feature</a>
    </div>
</div>
<div class="card">
    <form method="get" class="row" style="margin-bottom:1rem">
        <div>
            <label>Type</label>
            <select name="type">
                <option value="">All</option>
                @foreach($types as $t)
                    <option value="{{ $t }}" @selected(($filters['type'] ?? '') === $t)>{{ $t }}</option>
                @endforeach
            </select>
        </div>
        <div>
            <label>Placement</label>
            <select name="placement_status">
                <option value="">All</option>
                <option value="placed" @selected(($filters['placement_status'] ?? '') === 'placed')>placed</option>
                <option value="unplaced" @selected(($filters['placement_status'] ?? '') === 'unplaced')>unplaced</option>
            </select>
        </div>
        <div>
            <label>Level</label>
            <input name="level" value="{{ $filters['level'] ?? '' }}">
        </div>
        <div>
            <label>Search</label>
            <input name="search" value="{{ $filters['search'] ?? '' }}" placeholder="title or id">
        </div>
        <div><button class="btn" type="submit">Filter</button></div>
    </form>
    <table>
        <thead><tr><th>Title</th><th>Store</th><th>Type</th><th>Level</th><th>Status</th><th></th></tr></thead>
        <tbody>
        @foreach($features as $f)
            <tr>
                <td>{{ $f->title ?: '—' }}</td>
                <td class="muted">{{ $f->store?->name ?: '—' }}</td>
                <td>{{ $f->type }}</td>
                <td>{{ $f->level }}</td>
                <td>{{ $f->placement_status ?? '—' }}</td>
                <td>
                    <a href="{{ route('admin.features.edit', $f) }}">Edit</a>
                    <form class="actionsform" method="post" action="{{ route('admin.features.destroy', $f) }}" onsubmit="return confirm('Delete?')">
                        @csrf @method('DELETE')
                        <button class="btn danger" type="submit" style="padding:0.25rem 0.5rem;font-size:0.8rem">Delete</button>
                    </form>
                </td>
            </tr>
        @endforeach
        </tbody>
    </table>
    <div class="pagination">{{ $features->links() }}</div>
</div>
@endsection
