<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AuthController extends Controller
{
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => 'required|string',
        ]);

        $expected = (string) config('map.admin_token');

        if (! hash_equals($expected, $data['token'])) {
            return response()->json(['message' => 'Invalid admin token'], 401);
        }

        return response()->json([
            'ok' => true,
            'token' => $data['token'],
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        return response()->json(['ok' => true, 'authenticated' => true]);
    }
}
