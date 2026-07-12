@extends('admin.layout')

@section('title', 'Login')

@section('content')
<div class="card">
    <h1>Admin login</h1>
    <p class="muted">Enter the temporary ADMIN_TOKEN from <code>.env</code>.</p>
    @if($errors->any())
        <div class="errors">{{ $errors->first() }}</div>
    @endif
    <form method="post" action="{{ route('admin.login.submit') }}">
        @csrf
        <label>Token</label>
        <input type="password" name="token" required autofocus>
        <button class="btn" type="submit">Sign in</button>
    </form>
</div>
@endsection
