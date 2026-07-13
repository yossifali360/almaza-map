@extends('admin.layout')
@section('title', $group->exists ? 'Edit group' : 'New group')
@section('content')
<h1>{{ $group->exists ? 'Edit group' : 'New group' }}</h1>
<div class="card">
    <form method="post" action="{{ $group->exists ? route('admin.groups.update', $group) : route('admin.groups.store') }}">
        @csrf
        @if($group->exists) @method('PUT') @endif
        <label>Name</label>
        <input name="name" required value="{{ old('name', $group->name) }}">
        <label>Slug (optional)</label>
        <input name="slug" value="{{ old('slug', $group->slug) }}">
        <label>Sort order</label>
        <input name="sort_order" type="number" value="{{ old('sort_order', $group->sort_order ?? 0) }}">
        <label>Color</label>
        <input name="color" type="color" value="{{ old('color', $group->color ?? '#00C1D5') }}">
        <fieldset style="margin: 1rem 0; border: 1px solid var(--border, #333); padding: 0.75rem;">
            <legend>Level changer</legend>
            <p style="opacity:0.7;font-size:0.85rem;margin:0 0 0.5rem;">Assign stores in this group to elevator/stairs/escalator units. Flags are mutually exclusive.</p>
            <label><input type="checkbox" name="is_elevator" value="1" @checked(old('is_elevator', $group->is_elevator))> is_elevator — Elevator</label><br>
            <label><input type="checkbox" name="is_stairs" value="1" @checked(old('is_stairs', $group->is_stairs))> is_stairs — Stairs</label><br>
            <label><input type="checkbox" name="is_escalator" value="1" @checked(old('is_escalator', $group->is_escalator))> is_escalator — Escalator</label>
        </fieldset>
        <button class="btn" type="submit">Save</button>
        <a class="btn secondary" href="{{ route('admin.groups.index') }}">Cancel</a>
    </form>
</div>
@endsection
