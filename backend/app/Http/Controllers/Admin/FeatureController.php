<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Amenity;
use App\Models\Floor;
use App\Models\MapFeature;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\View\View;

class FeatureController extends Controller
{
    public function index(Request $request): View
    {
        $q = MapFeature::query()->orderByDesc('updated_at');

        if ($request->filled('type')) {
            $q->where('type', $request->string('type'));
        }
        if ($request->filled('level')) {
            $q->where('level', (float) $request->input('level'));
        }
        if ($request->filled('search')) {
            $s = '%'.$request->string('search').'%';
            $q->where(function ($w) use ($s) {
                $w->where('title', 'like', $s)->orWhere('id', 'like', $s);
            });
        }

        return view('admin.features.index', [
            'features' => $q->paginate(40)->withQueryString(),
            'types' => MapFeature::query()->select('type')->distinct()->orderBy('type')->pluck('type'),
            'filters' => $request->only(['type', 'level', 'search']),
        ]);
    }

    public function create(): View
    {
        return view('admin.features.form', [
            'feature' => new MapFeature(['level' => 0, 'type' => 'shop']),
            'floors' => Floor::orderByDesc('level')->get(),
            'amenities' => Amenity::orderBy('title')->get(),
            'featureTypes' => $this->featureTypes(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validated($request);
        $data['id'] = $data['id'] ?: (string) Str::uuid();
        MapFeature::create($data);

        return redirect()->route('admin.features.index')->with('status', 'Feature created');
    }

    public function edit(MapFeature $feature): View
    {
        return view('admin.features.form', [
            'feature' => $feature,
            'floors' => Floor::orderByDesc('level')->get(),
            'amenities' => Amenity::orderBy('title')->get(),
            'featureTypes' => $this->featureTypes(),
        ]);
    }

    public function update(Request $request, MapFeature $feature): RedirectResponse
    {
        $data = $this->validated($request, $feature->id);
        unset($data['id']);
        $feature->update($data);

        return redirect()->route('admin.features.index')->with('status', 'Feature updated');
    }

    public function destroy(MapFeature $feature): RedirectResponse
    {
        $feature->delete();

        return redirect()->route('admin.features.index')->with('status', 'Feature deleted');
    }

    private function validated(Request $request, ?string $id = null): array
    {
        $data = $request->validate([
            'id' => 'nullable|string|max:191',
            'type' => 'required|string|max:64',
            'class' => 'nullable|string|max:64',
            'level' => 'nullable|numeric',
            'floor_id' => 'nullable|exists:floors,id',
            'title' => 'nullable|string|max:191',
            'title_i18n_json' => 'nullable|string',
            'amenity_id' => 'nullable|string|exists:amenities,id',
            'usecase' => 'nullable|string|max:64',
            'visibility' => 'nullable|string|max:64',
            'geometry_json' => 'required|string',
            'metadata_json' => 'nullable|string',
        ]);

        $geometry = json_decode($data['geometry_json'], true);
        if (! is_array($geometry) || empty($geometry['type'])) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'geometry_json' => 'Geometry must be valid GeoJSON geometry JSON',
            ]);
        }

        $titleI18n = null;
        if (! empty($data['title_i18n_json'])) {
            $titleI18n = json_decode($data['title_i18n_json'], true);
        }

        $metadata = null;
        if (! empty($data['metadata_json'])) {
            $metadata = json_decode($data['metadata_json'], true);
        }

        return [
            'id' => $data['id'] ?? $id,
            'type' => $data['type'],
            'class' => $data['class'] ?? null,
            'level' => $data['level'] ?? null,
            'floor_id' => $data['floor_id'] ?? null,
            'title' => $data['title'] ?? null,
            'title_i18n' => $titleI18n,
            'amenity_id' => $data['amenity_id'] ?? null,
            'usecase' => $data['usecase'] ?? null,
            'visibility' => $data['visibility'] ?? null,
            'geometry' => $geometry,
            'metadata' => $metadata,
        ];
    }

    /** @return list<string> */
    private function featureTypes(): array
    {
        return [
            'shop', 'shop-booth', 'dining', 'dining-booth', 'entertainment',
            'anchor-shop', 'anchor-entertainment', 'facilities', 'elevator',
            'escalator', 'poi', 'floor', 'path-network',
            'parking_bays0', 'parking_bays-1', 'parking_bays05', 'parking_bays15',
        ];
    }
}
