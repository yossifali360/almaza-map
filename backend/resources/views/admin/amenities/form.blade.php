@extends('admin.layout')
@section('title', $amenity->exists ? 'Edit amenity' : 'New amenity')
@section('content')
<h1>{{ $amenity->exists ? 'Edit amenity' : 'New amenity' }}</h1>
<div class="card">
    <form method="post" enctype="multipart/form-data"
          action="{{ $amenity->exists ? route('admin.amenities.update', $amenity) : route('admin.amenities.store') }}">
        @csrf
        @if($amenity->exists) @method('PUT') @endif
        @unless($amenity->exists)
            <label>ID (optional UUID)</label>
            <input name="id" value="{{ old('id') }}">
        @endunless
        <label>Title</label>
        <input name="title" value="{{ old('title', $amenity->title) }}" required>
        <label>Icon PNG</label>
        <input type="file" name="icon" accept="image/png,image/*">
        <button class="btn" type="submit">Save</button>
        <a class="btn secondary" href="{{ route('admin.amenities.index') }}">Cancel</a>
    </form>
</div>
@endsection
