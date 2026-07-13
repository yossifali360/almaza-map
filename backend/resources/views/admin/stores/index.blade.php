@extends('admin.layout')
@section('title', 'Stores')
@section('content')
<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
    <h1>Stores</h1>
    <a class="btn" href="{{ route('admin.stores.create') }}">New store</a>
</div>
<div class="card">
    <table>
        <thead>
            <tr><th>Name</th><th>Group</th><th>Logo</th><th></th></tr>
        </thead>
        <tbody>
        @foreach($stores as $s)
            <tr>
                <td>{{ $s->name }}</td>
                <td class="muted">{{ $s->group?->name }}</td>
                <td>@if($s->logo_path)<span class="muted">yes</span>@else—@endif</td>
                <td>
                    <a href="{{ route('admin.stores.edit', $s) }}">Edit</a>
                    <form class="actionsform" method="post" action="{{ route('admin.stores.destroy', $s) }}" onsubmit="return confirm('Delete?')">
                        @csrf @method('DELETE')
                        <button class="btn danger" type="submit" style="padding:0.25rem 0.5rem;font-size:0.8rem">Delete</button>
                    </form>
                </td>
            </tr>
        @endforeach
        </tbody>
    </table>
    <div class="pagination">{{ $stores->links() }}</div>
</div>
@endsection
