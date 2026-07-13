<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Floor;
use App\Services\GeoJsonImportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class GeoJsonImportController extends Controller
{
    public function __construct(private GeoJsonImportService $service) {}

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'file' => 'required|file|max:51200',
            'floor_id' => 'nullable|exists:floors,id',
            'level' => 'nullable|numeric',
            'upsert' => 'nullable|boolean',
        ]);

        $file = $request->file('file');
        $ext = strtolower($file->getClientOriginalExtension());
        $contents = file_get_contents($file->getRealPath()) ?: '';

        $floorId = $data['floor_id'] ?? null;
        $level = isset($data['level']) ? (float) $data['level'] : null;
        $upsert = $request->boolean('upsert', true);

        try {
            if ($ext === 'csv') {
                $result = $this->service->importCsv($contents, $floorId, $level);
            } elseif (in_array($ext, ['json', 'geojson'], true)) {
                $decoded = json_decode($contents, true);
                if (! is_array($decoded)) {
                    throw new \InvalidArgumentException('Invalid JSON');
                }
                $result = $this->service->import($decoded, $floorId, $level, $upsert);
            } else {
                return response()->json(['message' => 'Use .geojson / .json or .csv'], 422);
            }
        } catch (\Throwable $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json([
            'ok' => true,
            'result' => $result,
        ]);
    }

    public function templateGeoJson(): StreamedResponse
    {
        $template = [
            'type' => 'FeatureCollection',
            'features' => [
                [
                    'type' => 'Feature',
                    'id' => 'shop-example-1',
                    'properties' => [
                        'type' => 'shop',
                        'level' => 0,
                        'title' => 'Example Store',
                    ],
                    'geometry' => [
                        'type' => 'Polygon',
                        'coordinates' => [[
                            [31.3652, 30.0816],
                            [31.3654, 30.0816],
                            [31.3654, 30.0814],
                            [31.3652, 30.0814],
                            [31.3652, 30.0816],
                        ]],
                    ],
                ],
            ],
        ];

        return response()->streamDownload(
            fn () => print(json_encode($template, JSON_PRETTY_PRINT)),
            'template.geojson',
            ['Content-Type' => 'application/geo+json']
        );
    }
}
