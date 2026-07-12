<?php

use App\Http\Controllers\Admin\AmenityController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\DxfImportController;
use App\Http\Controllers\Admin\FeatureController;
use App\Http\Controllers\Admin\FloorController;
use App\Http\Controllers\Admin\GeoJsonImportController;
use App\Http\Controllers\Api\MapDataController;
use App\Http\Middleware\AdminToken;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return redirect('/admin');
});

Route::prefix('api/v1')->group(function () {
    Route::get('/places', [MapDataController::class, 'places']);
    Route::get('/floors', [MapDataController::class, 'floors']);
    Route::get('/amenities', [MapDataController::class, 'amenities']);
    Route::get('/features', [MapDataController::class, 'features']);
    Route::get('/amenities/{id}/icon', [MapDataController::class, 'amenityIcon'])
        ->where('id', '[^/]+');
});

Route::prefix('admin')->name('admin.')->group(function () {
    Route::get('/login', [DashboardController::class, 'loginForm'])->name('login');
    Route::post('/login', [DashboardController::class, 'login'])->name('login.submit');

    Route::middleware(AdminToken::class)->group(function () {
        Route::post('/logout', [DashboardController::class, 'logout'])->name('logout');
        Route::get('/', [DashboardController::class, 'index'])->name('dashboard');
        Route::post('/seed', [DashboardController::class, 'seed'])->name('seed');

        Route::resource('amenities', AmenityController::class)->except(['show']);
        Route::resource('floors', FloorController::class)->except(['show']);
        Route::resource('features', FeatureController::class)->except(['show']);

        Route::get('/import', [GeoJsonImportController::class, 'create'])->name('geojson.create');
        Route::post('/import', [GeoJsonImportController::class, 'store'])->name('geojson.store');
        Route::get('/import/template.geojson', [GeoJsonImportController::class, 'templateGeoJson'])->name('geojson.template');
        Route::get('/import/template.csv', [GeoJsonImportController::class, 'templateCsv'])->name('geojson.template_csv');

        Route::get('/dxf', [DxfImportController::class, 'index'])->name('dxf.index');
        Route::get('/dxf/create', [DxfImportController::class, 'create'])->name('dxf.create');
        Route::post('/dxf', [DxfImportController::class, 'store'])->name('dxf.store');
        Route::get('/dxf/{dxf}/map', [DxfImportController::class, 'map'])->name('dxf.map');
        Route::post('/dxf/{dxf}/commit', [DxfImportController::class, 'commit'])->name('dxf.commit');
    });
});
