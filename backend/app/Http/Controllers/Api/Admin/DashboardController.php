<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Facility;
use App\Models\Floor;
use App\Models\MapFeature;
use App\Models\Place;
use App\Models\Store;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Artisan;

class DashboardController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json([
            'places' => Place::count(),
            'floors' => Floor::count(),
            'facilities' => Facility::count(),
            'stores' => Store::count(),
            'features' => MapFeature::count(),
        ]);
    }

    public function seed(): JsonResponse
    {
        Artisan::call('map:seed-from-static');

        return response()->json([
            'ok' => true,
            'output' => Artisan::output(),
        ]);
    }
}
