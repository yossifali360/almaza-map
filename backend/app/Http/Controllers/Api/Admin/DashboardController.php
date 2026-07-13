<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Amenity;
use App\Models\DxfImport;
use App\Models\Floor;
use App\Models\Group;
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
            'amenities' => Amenity::count(),
            'groups' => Group::count(),
            'stores' => Store::count(),
            'features' => MapFeature::count(),
            'imports' => DxfImport::count(),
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
