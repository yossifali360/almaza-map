<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Floor;
use App\Models\MapFeature;
use App\Models\Place;
use Illuminate\Http\JsonResponse;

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

    public function categories(): JsonResponse
    {
        $categories = Category::query()
            ->with(['subcategories' => fn ($q) => $q->orderBy('sort_order')->orderBy('name')])
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get()
            ->map(fn (Category $category) => [
                'id' => $category->id,
                'name' => $category->name,
                'slug' => $category->slug,
                'sort_order' => $category->sort_order,
                'subcategories' => $category->subcategories->map(fn ($sub) => [
                    'id' => $sub->id,
                    'category_id' => $sub->category_id,
                    'name' => $sub->name,
                    'slug' => $sub->slug,
                    'sort_order' => $sub->sort_order,
                ])->values(),
            ])
            ->values();

        return response()->json($categories);
    }

    public function features(): JsonResponse
    {
        $features = MapFeature::query()
            ->placed()
            ->with(['store.subcategory.category', 'facility'])
            ->orderBy('type')
            ->get()
            ->map->toGeoJsonFeature()
            ->values();

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $features,
        ]);
    }
}
