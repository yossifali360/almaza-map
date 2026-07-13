<?php

namespace App\Services;

use App\Models\Floor;
use App\Models\MapFeature;
use Illuminate\Support\Str;

class GeoJsonImportService
{
    /**
     * Import a GeoJSON FeatureCollection into map_features.
     *
     * @return array{created: int, updated: int, skipped: int, errors: list<string>}
     */
    public function import(array $geojson, ?string $defaultFloorId = null, ?float $defaultLevel = null, bool $upsert = true): array
    {
        if (($geojson['type'] ?? '') !== 'FeatureCollection' || ! is_array($geojson['features'] ?? null)) {
            throw new \InvalidArgumentException('File must be a GeoJSON FeatureCollection');
        }

        $floor = $defaultFloorId ? Floor::find($defaultFloorId) : null;
        if ($defaultLevel === null && $floor) {
            $defaultLevel = $floor->level;
        }

        $created = 0;
        $updated = 0;
        $skipped = 0;
        $errors = [];

        foreach ($geojson['features'] as $index => $feature) {
            try {
                if (($feature['type'] ?? '') !== 'Feature') {
                    $skipped++;
                    continue;
                }

                $geometry = $feature['geometry'] ?? null;
                if (! is_array($geometry) || empty($geometry['type']) || ! isset($geometry['coordinates'])) {
                    $errors[] = "Feature #{$index}: missing geometry";
                    $skipped++;
                    continue;
                }

                $props = is_array($feature['properties'] ?? null) ? $feature['properties'] : [];
                $type = $props['type'] ?? null;
                if (! $type) {
                    $errors[] = "Feature #{$index}: properties.type is required";
                    $skipped++;
                    continue;
                }

                $id = (string) ($feature['id'] ?? $props['id'] ?? Str::uuid());
                $level = array_key_exists('level', $props)
                    ? (float) $props['level']
                    : $defaultLevel;

                $payload = [
                    'type' => (string) $type,
                    'class' => $props['class'] ?? ($type === 'path-network' ? 'path' : null),
                    'level' => $level,
                    'floor_id' => $props['floor_id'] ?? $defaultFloorId,
                    'title' => $props['title'] ?? null,
                    'title_i18n' => $props['title_i18n'] ?? null,
                    'amenity_id' => $props['amenity'] ?? ($props['amenity_id'] ?? null),
                    'usecase' => $props['usecase'] ?? null,
                    'visibility' => $props['visibility'] ?? null,
                    'placement_status' => 'placed',
                    'geometry' => $geometry,
                    'metadata' => array_merge(
                        is_array($props['metadata'] ?? null) ? $props['metadata'] : [],
                        ['source' => 'geojson-import']
                    ),
                ];

                $known = [
                    'id', 'type', 'class', 'level', 'floor_id', 'title', 'title_i18n',
                    'amenity', 'amenity_id', 'usecase', 'visibility', 'metadata',
                ];
                $extra = array_diff_key($props, array_flip($known));
                $payload['properties_extra'] = $extra ?: null;

                if ($upsert) {
                    $existing = MapFeature::find($id);
                    if ($existing) {
                        $existing->update($payload);
                        $updated++;
                    } else {
                        MapFeature::create(array_merge(['id' => $id], $payload));
                        $created++;
                    }
                } else {
                    MapFeature::create(array_merge(['id' => (string) Str::uuid()], $payload));
                    $created++;
                }
            } catch (\Throwable $e) {
                $errors[] = "Feature #{$index}: ".$e->getMessage();
                $skipped++;
            }
        }

        return compact('created', 'updated', 'skipped', 'errors');
    }

    /**
     * Import simple CSV rows: title,type,level,lng,lat[,amenity_id]
     *
     * @return array{created: int, skipped: int, errors: list<string>}
     */
    public function importCsv(string $csv, ?string $defaultFloorId = null, ?float $defaultLevel = null): array
    {
        $lines = preg_split("/\r\n|\n|\r/", trim($csv)) ?: [];
        if ($lines === []) {
            throw new \InvalidArgumentException('CSV is empty');
        }

        $header = str_getcsv(array_shift($lines));
        $header = array_map(fn ($h) => strtolower(trim($h)), $header);
        $required = ['title', 'type', 'lng', 'lat'];
        foreach ($required as $col) {
            if (! in_array($col, $header, true)) {
                throw new \InvalidArgumentException("CSV must include columns: title,type,lng,lat (optional: level,amenity_id,id)");
            }
        }

        $created = 0;
        $skipped = 0;
        $errors = [];

        foreach ($lines as $i => $line) {
            if (trim($line) === '') {
                continue;
            }
            $cols = str_getcsv($line);
            $row = [];
            foreach ($header as $idx => $name) {
                $row[$name] = $cols[$idx] ?? null;
            }

            try {
                $lng = (float) $row['lng'];
                $lat = (float) $row['lat'];
                $type = (string) $row['type'];
                $level = isset($row['level']) && $row['level'] !== ''
                    ? (float) $row['level']
                    : $defaultLevel;

                MapFeature::create([
                    'id' => ! empty($row['id']) ? (string) $row['id'] : (string) Str::uuid(),
                    'type' => $type,
                    'level' => $level,
                    'floor_id' => $defaultFloorId,
                    'title' => $row['title'] ?: null,
                    'amenity_id' => $row['amenity_id'] ?? null,
                    'usecase' => $type === 'poi' ? 'poi' : null,
                    'placement_status' => 'placed',
                    'x' => $lng,
                    'y' => $lat,
                    'geometry' => [
                        'type' => 'Point',
                        'coordinates' => [$lng, $lat],
                    ],
                    'metadata' => ['source' => 'csv-import'],
                ]);
                $created++;
            } catch (\Throwable $e) {
                $errors[] = 'Row '.($i + 2).': '.$e->getMessage();
                $skipped++;
            }
        }

        return [
            'created' => $created,
            'updated' => 0,
            'skipped' => $skipped,
            'errors' => $errors,
        ];
    }
}
