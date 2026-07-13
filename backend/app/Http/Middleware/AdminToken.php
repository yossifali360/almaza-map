<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AdminToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $expected = (string) config('map.admin_token', 'almaza-admin-temp');

        if ($request->hasSession() && $request->session()->get('admin_authenticated') === true) {
            return $next($request);
        }

        $provided = $request->header('X-Admin-Token')
            ?? $this->bearerToken($request)
            ?? $request->query('token')
            ?? $request->input('token');

        if ($provided && hash_equals($expected, (string) $provided)) {
            if ($request->hasSession()) {
                $request->session()->put('admin_authenticated', true);
            }

            return $next($request);
        }

        if ($request->is('api/*') || $request->expectsJson()) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        return redirect()->route('admin.login');
    }

    private function bearerToken(Request $request): ?string
    {
        $header = $request->header('Authorization');
        if (! is_string($header) || ! str_starts_with($header, 'Bearer ')) {
            return null;
        }

        $token = trim(substr($header, 7));

        return $token !== '' ? $token : null;
    }
}
