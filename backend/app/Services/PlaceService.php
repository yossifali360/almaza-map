<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Place;
use Illuminate\Support\Str;

class PlaceService
{
    /** @param array<string, mixed> $data */
    public function create(array $data): Place
    {
        $data = $this->normalizePayload($data);
        $data['id'] = ($data['id'] ?? null) ?: (string) Str::uuid();

        return Place::create($data);
    }

    /** @param array<string, mixed> $data */
    public function update(Place $place, array $data): Place
    {
        $data = $this->normalizePayload($data);
        unset($data['id']);
        $place->update($data);

        return $place->fresh() ?? $place;
    }

    public function delete(Place $place): void
    {
        if ($place->floors()->exists()) {
            abort(422, 'Cannot delete place that still has floors. Delete or reassign floors first.');
        }

        $place->delete();
    }

    /**
     * Accept either flat lat/lng or nested location.{lat,lng}.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function normalizePayload(array $data): array
    {
        if (isset($data['location']) && is_array($data['location'])) {
            if (array_key_exists('lat', $data['location'])) {
                $data['lat'] = $data['location']['lat'];
            }
            if (array_key_exists('lng', $data['location'])) {
                $data['lng'] = $data['location']['lng'];
            }
            unset($data['location']);
        }

        return $data;
    }
}
