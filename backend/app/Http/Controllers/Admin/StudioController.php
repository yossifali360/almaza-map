<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Floor;
use App\Models\MapFeature;
use App\Models\Place;
use App\Models\Store;
use App\Services\FeaturePlacementService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\View\View;

class StudioController extends Controller
{
    public function __construct(private FeaturePlacementService $placement) {}

    public function index(): View
    {
        $place = Place::query()->first();
        $floors = Floor::orderByDesc('level')->get();

        return view('admin.studio.index', [
            'place' => $place,
            'floors' => $floors,
            'floorsPayload' => $floors->map(fn (Floor $f) => [
                'id' => $f->id,
                'level' => $f->level,
                'name' => $f->name,
                'anchors' => $f->anchors,
            ])->values(),
            'stores' => Store::with('group')->orderBy('name')->get(),
        ]);
    }

    public function uploadOverlay(Request $request): JsonResponse
    {
        $data = $request->validate([
            'image' => 'required|file|mimes:png,jpg,jpeg,webp|max:20480',
        ]);

        $previous = $request->session()->get('studio_overlay_path');
        if (is_string($previous) && $previous !== '') {
            Storage::disk('public')->delete($previous);
        }

        $path = $data['image']->store('studio-overlays', 'public');
        $request->session()->put('studio_overlay_path', $path);

        // Relative URL so it works on :8000 / 127.0.0.1 (APP_URL alone often breaks images)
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
            ?: $request->session()->get('studio_overlay_path');
        if (is_string($path) && $path !== '' && str_starts_with($path, 'studio-overlays/')) {
            Storage::disk('public')->delete($path);
        }
        $request->session()->forget('studio_overlay_path');

        return response()->json(['ok' => true]);
    }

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

    public function storeFeature(Request $request): JsonResponse
    {
        $data = $this->validatedStudio($request);
        $data['id'] = (string) Str::uuid();
        $feature = MapFeature::create($data);

        return response()->json($feature->fresh('store.group')->toGeoJsonFeature(), 201);
    }

    public function updateFeature(Request $request, MapFeature $feature): JsonResponse
    {
        $data = $this->validatedStudio($request);
        unset($data['id']);
        $feature->update($data);

        return response()->json($feature->fresh('store.group')->toGeoJsonFeature());
    }

    public function destroyFeature(MapFeature $feature): JsonResponse
    {
        $feature->delete();

        return response()->json(['ok' => true]);
    }

    /** @return array<string, mixed> */
    private function validatedStudio(Request $request): array
    {
        $data = $request->validate([
            'type' => 'required|string|max:64',
            'class' => 'nullable|string|max:64',
            'level' => 'nullable|numeric',
            'floor_id' => 'nullable|exists:floors,id',
            'store_id' => 'nullable|exists:stores,id',
            'title' => 'nullable|string|max:191',
            'x' => 'nullable|numeric',
            'y' => 'nullable|numeric',
            'geometry' => 'nullable|array',
            'placement_status' => 'nullable|in:unplaced,placed',
        ]);

        return $this->placement->apply([
            'type' => $data['type'],
            'class' => $data['class'] ?? null,
            'level' => $data['level'] ?? null,
            'floor_id' => $data['floor_id'] ?? null,
            'store_id' => $data['store_id'] ?? null,
            'title' => $data['title'] ?? null,
            'x' => $data['x'] ?? null,
            'y' => $data['y'] ?? null,
            'geometry' => $data['geometry'] ?? null,
            'placement_status' => $data['placement_status'] ?? 'placed',
        ]);
    }
}
