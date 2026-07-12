<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $expected = (string) config('map.admin_token', env('ADMIN_TOKEN', 'almaza-admin-temp'));

        if ($request->session()->get('admin_authenticated') === true) {
            return $next($request);
        }

        $provided = $request->header('X-Admin-Token')
            ?? $request->query('token')
            ?? $request->input('token');

        if ($provided && hash_equals($expected, (string) $provided)) {
            $request->session()->put('admin_authenticated', true);

            return $next($request);
        }

        if ($request->expectsJson()) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        return redirect()->route('admin.login');
    }
}
