<?php

declare(strict_types=1);

use App\Http\Controllers\Api\Admin\AmenityController;
use App\Http\Controllers\Api\Admin\AuthController;
use App\Http\Controllers\Api\Admin\DashboardController;
use App\Http\Controllers\Api\Admin\DxfImportController;
use App\Http\Controllers\Api\Admin\FeatureController;
use App\Http\Controllers\Api\Admin\FloorController;
use App\Http\Controllers\Api\Admin\GeoJsonImportController;
use App\Http\Controllers\Api\Admin\GroupController;
use App\Http\Controllers\Api\Admin\PlaceController;
use App\Http\Controllers\Api\Admin\StoreController;
use App\Http\Controllers\Api\Admin\StudioController;
use App\Http\Middleware\AdminToken;
use Illuminate\Support\Facades\Route;

Route::prefix('v1/admin')->group(function () {
    Route::post('/login', [AuthController::class, 'login']);

    Route::middleware(AdminToken::class)->group(function () {
        Route::get('/me', [AuthController::class, 'me']);
        Route::get('/dashboard', [DashboardController::class, 'index']);
        Route::post('/seed', [DashboardController::class, 'seed']);

        Route::get('/places/options', [PlaceController::class, 'options']);

        Route::get('/amenities/options', [AmenityController::class, 'options']);
        Route::apiResource('amenities', AmenityController::class);

        Route::get('/floors/options', [FloorController::class, 'options']);
        Route::apiResource('floors', FloorController::class);

        Route::get('/groups/options', [GroupController::class, 'options']);
        Route::apiResource('groups', GroupController::class);

        Route::get('/stores/options', [StoreController::class, 'options']);
        Route::apiResource('stores', StoreController::class);

        Route::get('/features/meta', [FeatureController::class, 'meta']);
        Route::apiResource('features', FeatureController::class);

        Route::get('/studio/context', [StudioController::class, 'context']);
        Route::get('/studio/features', [StudioController::class, 'features']);
        Route::post('/studio/features', [StudioController::class, 'storeFeature']);
        Route::put('/studio/features/{feature}', [StudioController::class, 'updateFeature']);
        Route::delete('/studio/features/{feature}', [StudioController::class, 'destroyFeature']);
        Route::post('/studio/overlay', [StudioController::class, 'uploadOverlay']);
        Route::delete('/studio/overlay', [StudioController::class, 'destroyOverlay']);

        Route::post('/import/geojson', [GeoJsonImportController::class, 'store']);
        Route::get('/import/geojson/template', [GeoJsonImportController::class, 'templateGeoJson']);

        Route::get('/dxf', [DxfImportController::class, 'index']);
        Route::post('/dxf', [DxfImportController::class, 'store']);
        Route::get('/dxf/{dxf}', [DxfImportController::class, 'show']);
        Route::post('/dxf/{dxf}/commit', [DxfImportController::class, 'commit']);
    });
});
