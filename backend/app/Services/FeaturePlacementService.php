<?php

namespace App\Services;

/**
 * Sync MapFeature placement: X=lng, Y=lat, Z=level → GeoJSON when possible.
 */
class FeaturePlacementService
{
    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    public function apply(array $data): array
    {
        $type = $data['type'] ?? 'shop';
        $level = isset($data['level']) ? (float) $data['level'] : null;
        $x = isset($data['x']) && $data['x'] !== '' && $data['x'] !== null ? (float) $data['x'] : null;
        $y = isset($data['y']) && $data['y'] !== '' && $data['y'] !== null ? (float) $data['y'] : null;
        $geometry = $data['geometry'] ?? null;

        $isPointLike = in_array($type, ['poi', 'landmark', 'gate'], true)
            || (($geometry['type'] ?? null) === 'Point');

        if ($isPointLike && $x !== null && $y !== null) {
            $geometry = [
                'type' => 'Point',
                'coordinates' => [$x, $y],
            ];
        }

        $hasGeometry = is_array($geometry)
            && ! empty($geometry['type'])
            && array_key_exists('coordinates', $geometry);

        $status = $data['placement_status'] ?? null;
        if ($status !== 'placed' && $status !== 'unplaced') {
            $status = $hasGeometry ? 'placed' : 'unplaced';
        }

        if ($status === 'unplaced') {
            // Keep explicit unplaced even if geometry was pasted.
        } elseif ($hasGeometry) {
            $status = 'placed';
        } else {
            $status = 'unplaced';
            $geometry = null;
        }

        // For path-network, ensure class=path for visitor routing.
        $class = $data['class'] ?? null;
        if (($type === 'path-network' || $type === 'routing') && ! $class) {
            $class = 'path';
        }
        if ($type === 'walkable' && ! $class) {
            $class = 'walkable';
        }
        if ($type === 'gate' && ! $class) {
            $class = 'gate';
        }

        $usecase = $data['usecase'] ?? null;
        if ($type === 'path-network' && ! $usecase) {
            $usecase = 'routing';
        }
        if ($type === 'walkable' && ! $usecase) {
            $usecase = 'routing';
        }
        if ($type === 'gate' && ! $usecase) {
            $usecase = 'routing';
        }

        $data['x'] = $x;
        $data['y'] = $y;
        $data['level'] = $level;
        $data['geometry'] = $hasGeometry ? $geometry : null;
        $data['placement_status'] = $status;
        $data['class'] = $class;
        $data['usecase'] = $usecase;

        return $data;
    }
}
