@extends('admin.layout')
@section('title', 'Amenities')
@section('content')
<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
    <h1>Amenities</h1>
    <a class="btn" href="{{ route('admin.amenities.create') }}">New amenity</a>
</div>
<div class="card">
    <table>
        <thead>
            <tr><th>Title</th><th>ID</th><th>Icon</th><th></th></tr>
        </thead>
        <tbody>
        @foreach($amenities as $a)
            <tr>
                <td>{{ $a->title }}</td>
                <td class="muted" style="max-width:240px;word-break:break-all">{{ $a->id }}</td>
                <td>@if($a->icon_path)<span class="muted">yes</span>@else—@endif</td>
                <td>
                    <a href="{{ route('admin.amenities.edit', $a) }}">Edit</a>
                    <form class="actions form" method="post" action="{{ route('admin.amenities.destroy', $a) }}" onsubmit="return confirm('Delete?')">
                        @csrf @method('DELETE')
                        <button class="btn danger" type="submit" style="padding:0.25rem 0.5rem;font-size:0.8rem">Delete</button>
                    </form>
                </td>
            </tr>
        @endforeach
        </tbody>
    </table>
    <div class="pagination">{{ $amenities->links() }}</div>
</div>
@endsection
