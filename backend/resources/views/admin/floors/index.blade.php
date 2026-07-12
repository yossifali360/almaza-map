@extends('admin.layout')
@section('title', 'Floors')
@section('content')
<div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap">
    <h1>Floors</h1>
    <a class="btn" href="{{ route('admin.floors.create') }}">New floor</a>
</div>
<div class="card">
    <table>
        <thead><tr><th>Name</th><th>Level</th><th>Place</th><th></th></tr></thead>
        <tbody>
        @foreach($floors as $f)
            <tr>
                <td>{{ $f->name }}</td>
                <td>{{ $f->level }}</td>
                <td class="muted">{{ $f->place?->name }}</td>
                <td>
                    <a href="{{ route('admin.floors.edit', $f) }}">Edit</a>
                    <form class="actions form" method="post" action="{{ route('admin.floors.destroy', $f) }}" onsubmit="return confirm('Delete?')">
                        @csrf @method('DELETE')
                        <button class="btn danger" type="submit" style="padding:0.25rem 0.5rem;font-size:0.8rem">Delete</button>
                    </form>
                </td>
            </tr>
        @endforeach
        </tbody>
    </table>
    <div class="pagination">{{ $floors->links() }}</div>
</div>
@endsection
