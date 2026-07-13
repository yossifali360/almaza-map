<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\FeatureRequest;
use App\Http\Resources\Admin\FeatureResource;
use App\Models\MapFeature;
use App\Services\FeatureService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class StudioController extends Controller
{
    public function __construct(private FeatureService $features) {}

    public function features(Request $request): JsonResponse
    {
        $q = MapFeature::query()->with('store.group')->orderByDesc('updated_at');
        if ($request->filled('level')) {
            $q->where('level', (float) $request->input('level'));
        }
        if ($request->boolean('placed_only')) {
            $q->placed();
        }

        return response()->json([
            'type' => 'FeatureCollection',
            'features' => $q->get()->map->toGeoJsonFeature()->values(),
        ]);
    }

    public function storeFeature(FeatureRequest $request): JsonResponse
    {
        $feature = $this->features->create($request->validated());

        return response()->json($feature->toGeoJsonFeature(), 201);
    }

    public function updateFeature(FeatureRequest $request, MapFeature $feature): JsonResponse
    {
        $feature = $this->features->update($feature, $request->validated());

        return response()->json($feature->toGeoJsonFeature());
    }

    public function destroyFeature(MapFeature $feature): JsonResponse
    {
        $this->features->delete($feature);

        return response()->json(['ok' => true]);
    }

    public function uploadOverlay(Request $request): JsonResponse
    {
        $data = $request->validate([
            'image' => 'required|file|max:20480|mimetypes:image/png,image/jpeg,image/jpg,image/webp,image/gif',
        ]);

        if ($request->hasSession()) {
            $previous = $request->session()->get('studio_overlay_path');
            if (is_string($previous) && $previous !== '') {
                Storage::disk('public')->delete($previous);
            }
        }

        $path = $data['image']->store('studio-overlays', 'public');
        if ($request->hasSession()) {
            $request->session()->put('studio_overlay_path', $path);
        }

        return response()->json([
            'path' => $path,
            'url' => asset('storage/'.$path),
            'url_path' => '/storage/'.$path,
        ]);
    }

    public function destroyOverlay(Request $request): JsonResponse
    {
        $path = $request->input('path')
            ?: $request->query('path')
            ?: ($request->hasSession() ? $request->session()->get('studio_overlay_path') : null);

        if (is_string($path) && $path !== '' && str_starts_with($path, 'studio-overlays/')) {
            Storage::disk('public')->delete($path);
        }
        if ($request->hasSession()) {
            $request->session()->forget('studio_overlay_path');
        }

        return response()->json(['ok' => true]);
    }

    public function context(): JsonResponse
    {
        $place = \App\Models\Place::query()->first();
        $floors = \App\Models\Floor::orderByDesc('level')->get();
        $stores = \App\Models\Store::with('group')->orderBy('name')->get();

        return response()->json([
            'place' => $place ? [
                'id' => $place->id,
                'name' => $place->name,
                'lng' => $place->lng,
                'lat' => $place->lat,
            ] : ['lng' => 31.365422, 'lat' => 30.081438],
            'floors' => $floors->map(fn ($f) => [
                'id' => $f->id,
                'level' => $f->level,
                'name' => $f->name,
                'anchors' => $f->anchors,
            ])->values(),
            'stores' => $stores->map(fn ($s) => [
                'id' => $s->id,
                'name' => $s->name,
                'group_id' => $s->group_id,
                'group_name' => $s->group?->name,
                'color' => $s->group?->color ?: '#00C1D5',
                'logo_url' => $s->logo_path ? '/storage/'.$s->logo_path : null,
                'is_elevator' => (bool) $s->group?->is_elevator,
                'is_stairs' => (bool) $s->group?->is_stairs,
                'is_escalator' => (bool) $s->group?->is_escalator,
            ])->values(),
        ]);
    }
}
