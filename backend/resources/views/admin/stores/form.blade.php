@extends('admin.layout')
@section('title', $store->exists ? 'Edit store' : 'New store')
@section('content')
<h1>{{ $store->exists ? 'Edit store' : 'New store' }}</h1>
<div class="card">
    <form method="post" action="{{ $store->exists ? route('admin.stores.update', $store) : route('admin.stores.store') }}" enctype="multipart/form-data">
        @csrf
        @if($store->exists) @method('PUT') @endif
        <label>Group</label>
        <select name="group_id" required>
            <option value="">—</option>
            @foreach($groups as $g)
                <option value="{{ $g->id }}" @selected(old('group_id', $store->group_id) == $g->id)>{{ $g->name }}</option>
            @endforeach
        </select>
        <label>Name</label>
        <input name="name" required value="{{ old('name', $store->name) }}">
        <label>Amenity (optional category)</label>
        <select name="amenity_id">
            <option value="">—</option>
            @foreach($amenities as $a)
                <option value="{{ $a->id }}" @selected(old('amenity_id', $store->amenity_id) == $a->id)>{{ $a->title }}</option>
            @endforeach
        </select>
        <label>Title i18n JSON</label>
        <textarea name="title_i18n_json">{{ old('title_i18n_json', $store->title_i18n ? json_encode($store->title_i18n, JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE) : '') }}</textarea>
        <label>Logo</label>
        <input type="file" name="logo" accept="image/*">
        @if($store->logo_path)
            <p class="muted">Current logo on file.</p>
        @endif
        <button class="btn" type="submit">Save</button>
        <a class="btn secondary" href="{{ route('admin.stores.index') }}">Cancel</a>
    </form>
</div>
@endsection
