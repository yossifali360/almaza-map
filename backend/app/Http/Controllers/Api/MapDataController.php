<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Amenity;
use App\Models\Floor;
use App\Models\MapFeature;
use App\Models\Place;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

class MapDataController extends Controller
{
    public function places(): JsonResponse
    {
        return response()->json(
            Place::query()->orderBy('name')->get()->map->toApiArray()->values()
        );
    }

    public function floors(): JsonResponse
    {
        return response()->json(
            Floor::query()->orderByDesc('level')->get()->map->toApiArray()->values()
        );
    }

    public function amenities(): JsonResponse
    {
        return response()->json(
            Amenity::query()->orderBy('title')->get()->map->toApiArray()->values()
        );
    }

    public function features(): JsonResponse
    {
        $features = MapFeature::query()
            ->placed()
            ->with('store.group')
            ->orderBy('type')
            ->get()
            ->map->toGeoJsonFeature()
            ->values();

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features,
        ]);
    }

    public function amenityIcon(string $id): Response
    {
        $amenity = Amenity::find($id);
        if (! $amenity || ! $amenity->icon_path) {
            abort(404);
        }

        $disk = Storage::disk('public');
        if (! $disk->exists($amenity->icon_path)) {
            abort(404);
        }

        return response()->file($disk->path($amenity->icon_path), [
            'Content-Type' => 'image/png',
            'Cache-Control' => 'public, max-age=86400',
        ]);
    }
}
