@extends('admin.layout')
@section('title', 'Groups')
@section('content')
<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
    <h1>Groups</h1>
    <a class="btn" href="{{ route('admin.groups.create') }}">New group</a>
</div>
<div class="card">
    <table>
        <thead>
            <tr><th>Name</th><th>Slug</th><th>Sort</th><th>Stores</th><th></th></tr>
        </thead>
        <tbody>
        @foreach($groups as $g)
            <tr>
                <td>{{ $g->name }}</td>
                <td class="muted">{{ $g->slug }}</td>
                <td>{{ $g->sort_order }}</td>
                <td>{{ $g->stores()->count() }}</td>
                <td>
                    <a href="{{ route('admin.groups.edit', $g) }}">Edit</a>
                    <form class="actionsform" method="post" action="{{ route('admin.groups.destroy', $g) }}" onsubmit="return confirm('Delete group and its stores?')">
                        @csrf @method('DELETE')
                        <button class="btn danger" type="submit" style="padding:0.25rem 0.5rem;font-size:0.8rem">Delete</button>
                    </form>
                </td>
            </tr>
        @endforeach
        </tbody>
    </table>
    <div class="pagination">{{ $groups->links() }}</div>
</div>
@endsection
