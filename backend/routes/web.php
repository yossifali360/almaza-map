<?php

use App\Http\Controllers\Api\MapDataController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    $admin = rtrim((string) config('map.admin_url', 'http://localhost:5174'), '/');

    return redirect()->away($admin);
});

Route::prefix('api/v1')->group(function () {
    Route::get('/places', [MapDataController::class, 'places']);
    Route::get('/floors', [MapDataController::class, 'floors']);
    Route::get('/amenities', [MapDataController::class, 'amenities']);
    Route::get('/features', [MapDataController::class, 'features']);
    Route::get('/amenities/{id}/icon', [MapDataController::class, 'amenityIcon'])
        ->where('id', '[^/]+');
});

// Legacy Blade admin → React SPA
Route::prefix('admin')->group(function () {
    Route::any('{any?}', function () {
        $admin = rtrim((string) config('map.admin_url', 'http://localhost:5174'), '/');

        return redirect()->away($admin);
    })->where('any', '.*');
});
