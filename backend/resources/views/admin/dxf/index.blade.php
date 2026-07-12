@extends('admin.layout')
@section('title', 'DXF imports')
@section('content')
<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
    <h1>DXF imports</h1>
    <a class="btn" href="{{ route('admin.dxf.create') }}">Upload DXF</a>
</div>
<div class="card">
    <table>
        <thead><tr><th>File</th><th>Status</th><th>Features</th><th>Level</th><th>When</th><th></th></tr></thead>
        <tbody>
        @forelse($imports as $imp)
            <tr>
                <td>{{ $imp->filename }}</td>
                <td>{{ $imp->status }}</td>
                <td>{{ $imp->features_created }}</td>
                <td>{{ $imp->level }}</td>
                <td class="muted">{{ $imp->created_at }}</td>
                <td>
                    @if($imp->status === 'preview')
                        <a href="{{ route('admin.dxf.map', $imp) }}">Continue mapping</a>
                    @endif
                </td>
            </tr>
        @empty
            <tr><td colspan="6" class="muted">No imports yet.</td></tr>
        @endforelse
        </tbody>
    </table>
    <div class="pagination">{{ $imports->links() }}</div>
</div>
@endsection
