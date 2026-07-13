<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>@yield('title', 'Map Admin') — Almaza</title>
    <style>
        :root {
            --bg: #0f1419;
            --panel: #1a2332;
            --text: #e8eef7;
            --muted: #8b9bb4;
            --accent: #00c1d5;
            --danger: #ef4444;
            --border: #2a3648;
        }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            font-family: "Segoe UI", system-ui, sans-serif;
            background: var(--bg);
            color: var(--text);
            min-height: 100vh;
        }
        a { color: var(--accent); text-decoration: none; }
        a:hover { text-decoration: underline; }
        .layout { display: grid; grid-template-columns: 220px 1fr; min-height: 100vh; }
        nav {
            background: var(--panel);
            border-right: 1px solid var(--border);
            padding: 1.25rem 1rem;
        }
        nav .brand { font-weight: 700; margin-bottom: 1.5rem; color: var(--accent); }
        nav a {
            display: block;
            padding: 0.5rem 0.65rem;
            border-radius: 6px;
            color: var(--text);
            margin-bottom: 0.25rem;
        }
        nav a:hover { background: #243044; text-decoration: none; }
        main { padding: 1.5rem 2rem; }
        h1 { margin: 0 0 1rem; font-size: 1.5rem; }
        .card {
            background: var(--panel);
            border: 1px solid var(--border);
            border-radius: 10px;
            padding: 1rem 1.25rem;
            margin-bottom: 1rem;
        }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0.75rem; }
        .stat { text-align: center; }
        .stat strong { display: block; font-size: 1.6rem; color: var(--accent); }
        .stat span { color: var(--muted); font-size: 0.85rem; }
        table { width: 100%; border-collapse: collapse; }
        th, td { text-align: left; padding: 0.55rem 0.4rem; border-bottom: 1px solid var(--border); font-size: 0.9rem; vertical-align: top; }
        th { color: var(--muted); font-weight: 600; }
        label { display: block; margin: 0.75rem 0 0.3rem; color: var(--muted); font-size: 0.85rem; }
        input, select, textarea {
            width: 100%;
            background: var(--bg);
            border: 1px solid var(--border);
            color: var(--text);
            border-radius: 6px;
            padding: 0.5rem 0.65rem;
            font: inherit;
        }
        textarea { min-height: 120px; font-family: ui-monospace, monospace; font-size: 0.85rem; }
        .btn {
            display: inline-block;
            background: var(--accent);
            color: #04262b;
            border: 0;
            border-radius: 6px;
            padding: 0.5rem 0.9rem;
            font-weight: 600;
            cursor: pointer;
            margin-top: 0.75rem;
            margin-right: 0.4rem;
        }
        .btn.secondary { background: #334155; color: var(--text); }
        .btn.danger { background: var(--danger); color: #fff; }
        .flash { background: #134e4a; border: 1px solid #0f766e; padding: 0.75rem 1rem; border-radius: 8px; margin-bottom: 1rem; }
        .errors { background: #450a0a; border: 1px solid #991b1b; padding: 0.75rem 1rem; border-radius: 8px; margin-bottom: 1rem; }
        .muted { color: var(--muted); }
        .row { display: flex; gap: 1rem; flex-wrap: wrap; align-items: end; }
        .row > * { flex: 1; min-width: 160px; }
        .login-wrap { max-width: 380px; margin: 12vh auto; }
        .actions form { display: inline; }
        .actions form .btn { margin-top: 0; }
        .pagination { margin-top: 1rem; }
        .pagination a, .pagination span { margin-right: 0.4rem; }
    </style>
</head>
<body>
@if(request()->routeIs('admin.login'))
    <div class="login-wrap">
        @yield('content')
    </div>
@else
<div class="layout">
    <nav>
        <div class="brand">Map Admin</div>
        <a href="{{ route('admin.dashboard') }}">Dashboard</a>
        <a href="{{ route('admin.studio') }}">Map Studio</a>
        <a href="{{ route('admin.groups.index') }}">Groups</a>
        <a href="{{ route('admin.stores.index') }}">Stores</a>
        <a href="{{ route('admin.amenities.index') }}">Amenities</a>
        <a href="{{ route('admin.floors.index') }}">Floors</a>
        <a href="{{ route('admin.features.index') }}">Features</a>
        <a href="{{ route('admin.geojson.create') }}">Import GeoJSON/CSV</a>
        <a href="{{ route('admin.dxf.index') }}">DXF (advanced)</a>
        <form method="post" action="{{ route('admin.logout') }}" style="margin-top:1.5rem">
            @csrf
            <button class="btn secondary" type="submit">Logout</button>
        </form>
    </nav>
    <main>
        @if(session('status'))
            <div class="flash">{{ session('status') }}</div>
        @endif
        @if($errors->any())
            <div class="errors">
                <ul style="margin:0;padding-left:1.1rem">
                    @foreach($errors->all() as $error)
                        <li>{{ $error }}</li>
                    @endforeach
                </ul>
            </div>
        @endif
        @yield('content')
    </main>
</div>
@endif
</body>
</html>
