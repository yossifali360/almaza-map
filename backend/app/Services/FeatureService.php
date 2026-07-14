<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\MapFeature;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class FeatureService
{
    public function __construct(private FeaturePlacementService $placement) {}

    public function paginate(Request $request): LengthAwarePaginator
    {
        $q = MapFeature::query()->with(['store.group', 'facility'])->orderByDesc('updated_at');

        if ($request->filled('type')) {
            $q->where('type', $request->string('type'));
        }
        if ($request->filled('level')) {
            $q->where('level', (float) $request->input('level'));
        }
        if ($request->filled('placement_status')) {
            $q->where('placement_status', $request->string('placement_status'));
        }
        if ($request->filled('search')) {
            $s = '%'.$request->string('search').'%';
            $q->where(function ($w) use ($s) {
                $w->where('title', 'like', $s)->orWhere('id', 'like', $s);
            });
        }

        return $q->paginate((int) $request->input('per_page', 40));
    }

    /** @param array<string, mixed> $data */
    public function create(array $data): MapFeature
    {
        $payload = $this->placement->apply($data);
        $payload['id'] = $payload['id'] ?? (string) Str::uuid();

        return MapFeature::create($payload)->load(['store.group', 'facility']);
    }

    /** @param array<string, mixed> $data */
    public function update(MapFeature $feature, array $data): MapFeature
    {
        // Preserve fields omitted from partial studio updates
        foreach (['type', 'class', 'level', 'floor_id', 'store_id', 'facility_id', 'title', 'title_i18n', 'usecase', 'visibility', 'x', 'y', 'geometry', 'cad_geometry', 'placement_status', 'properties_extra'] as $key) {
            if (! array_key_exists($key, $data)) {
                $data[$key] = $feature->{$key};
            }
        }

        if (array_key_exists('metadata', $data) && is_array($data['metadata'])) {
            $existing = is_array($feature->metadata) ? $feature->metadata : [];
            $data['metadata'] = array_replace_recursive($existing, $data['metadata']);
        } elseif (! array_key_exists('metadata', $data)) {
            $data['metadata'] = $feature->metadata;
        }

        $payload = $this->placement->apply($data);
        unset($payload['id']);
        $feature->update($payload);

        return $feature->fresh(['store.group', 'facility']) ?? $feature;
    }

    public function delete(MapFeature $feature): void
    {
        $feature->delete();
    }

    /** @return list<string> */
    public function featureTypes(): array
    {
        return [
            'shop', 'shop-booth', 'dining', 'dining-booth', 'entertainment',
            'anchor-shop', 'anchor-entertainment', 'facilities', 'elevator',
            'escalator', 'stairs', 'poi', 'gate', 'floor', 'path-network',
            'dead-zone',
            'parking_bays0', 'parking_bays-1', 'parking_bays05', 'parking_bays15',
        ];
    }
}
