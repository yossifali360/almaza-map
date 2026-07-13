<?php

namespace App\Services;

use App\Models\DxfImport;
use App\Models\Floor;
use App\Models\MapFeature;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class DxfImportService
{
    public function __construct(
        private DxfParser $parser,
        private Georeferencer $georeferencer,
    ) {}

    public function previewFromPath(string $absolutePath): array
    {
        $parsed = $this->parser->parseFile($absolutePath);
        $extents = $this->georeferencer->extents($parsed['entities']);

        $byLayer = [];
        foreach ($parsed['entities'] as $entity) {
            $layer = $entity['layer'];
            $byLayer[$layer] = ($byLayer[$layer] ?? 0) + 1;
        }

        // Ensure JSON-safe keys/values (CAD layer names may be non-UTF-8).
        return $this->utf8Deep([
            'layers' => $parsed['layers'],
            'entity_count' => $parsed['entity_count'],
            'counts_by_layer' => $byLayer,
            'extents' => $extents,
        ]);
    }

    private function utf8Deep(mixed $value): mixed
    {
        if (is_string($value)) {
            if (mb_check_encoding($value, 'UTF-8')) {
                return $value;
            }

            foreach (['ISO-8859-6', 'Windows-1252', 'ISO-8859-1'] as $from) {
                try {
                    $converted = mb_convert_encoding($value, 'UTF-8', $from);
                } catch (\ValueError) {
                    continue;
                }
                if (is_string($converted) && mb_check_encoding($converted, 'UTF-8')) {
                    return $converted;
                }
            }

            $iconv = @iconv('CP1256', 'UTF-8//IGNORE', $value);
            if (is_string($iconv) && $iconv !== '') {
                return $iconv;
            }

            return mb_scrub($value, 'UTF-8');
        }

        if (is_array($value)) {
            $out = [];
            foreach ($value as $k => $v) {
                $key = is_string($k) ? $this->utf8Deep($k) : $k;
                $out[$key] = $this->utf8Deep($v);
            }

            return $out;
        }

        return $value;
    }

    /**
     * @param  array<string, string>  $layerMapping  layer => feature type (skip empty)
     */
    public function commit(DxfImport $import, array $layerMapping, array $georeference): int
    {
        $path = Storage::disk('local')->path($import->stored_path);
        $parsed = $this->parser->parseFile($path);
        $extents = $this->georeferencer->extents($parsed['entities']);

        if (($georeference['mode'] ?? '') === 'anchors') {
            $georeference['cad_min_x'] = $extents['min_x'];
            $georeference['cad_max_x'] = $extents['max_x'];
            $georeference['cad_min_y'] = $extents['min_y'];
            $georeference['cad_max_y'] = $extents['max_y'];

            $floor = $import->floor_id ? Floor::find($import->floor_id) : null;
            if ($floor && empty($georeference['anchors']) && is_array($floor->anchors)) {
                $georeference['anchors'] = $floor->anchors;
            }
        }

        $created = 0;
        $level = $import->level;
        $floorId = $import->floor_id;

        foreach ($parsed['entities'] as $entity) {
            $type = $layerMapping[$entity['layer']] ?? null;
            if (! $type || $type === 'skip') {
                continue;
            }

            $mode = $georeference['mode'] ?? 'blank';
            $geometry = null;
            $cadGeometry = [
                'type' => $entity['type'],
                'closed' => $entity['closed'] ?? false,
                'points' => $entity['points'],
            ];

            if ($mode !== 'blank') {
                $coords = $this->georeferencer->transformRing($entity['points'], $georeference);
                $geometry = $this->toGeometry($entity, $coords);
                if ($geometry === null) {
                    continue;
                }
            }

            $id = (string) Str::uuid();
            MapFeature::create([
                'id' => $id,
                'type' => $type,
                'class' => $type === 'path-network' ? 'path' : null,
                'level' => $level,
                'floor_id' => $floorId,
                'title' => null,
                'usecase' => $type === 'poi' ? 'poi' : ($type === 'path-network' ? 'routing' : null),
                'placement_status' => $geometry ? 'placed' : 'unplaced',
                'geometry' => $geometry,
                'cad_geometry' => $cadGeometry,
                'metadata' => [
                    'source' => 'dxf',
                    'dxf_import_id' => $import->id,
                    'dxf_layer' => $entity['layer'],
                ],
            ]);
            $created++;
        }

        $import->update([
            'layer_mapping' => $layerMapping,
            'georeference' => $georeference,
            'status' => 'imported',
            'features_created' => $created,
            'error_message' => null,
        ]);

        return $created;
    }

    /**
     * @param  list<array{0: float, 1: float}>  $coords  [lng, lat]
     */
    private function toGeometry(array $entity, array $coords): ?array
    {
        $type = $entity['type'];
        $closed = $entity['closed'] ?? false;

        if ($type === 'POINT' || count($coords) === 1) {
            return [
                'type' => 'Point',
                'coordinates' => $coords[0],
            ];
        }

        if (($type === 'LWPOLYLINE' || $type === 'POLYLINE') && ($closed || count($coords) > 3)) {
            $ring = $coords;
            $first = $ring[0];
            $last = $ring[count($ring) - 1];
            if ($first[0] !== $last[0] || $first[1] !== $last[1]) {
                $ring[] = $first;
            }

            return [
                'type' => 'Polygon',
                'coordinates' => [$ring],
            ];
        }

        return [
            'type' => 'LineString',
            'coordinates' => $coords,
        ];
    }
}
