<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Floor;
use App\Services\GeoJsonImportService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class GeoJsonImportController extends Controller
{
    public function __construct(private GeoJsonImportService $service) {}

    public function create(): View
    {
        return view('admin.geojson.create', [
            'floors' => Floor::orderByDesc('level')->get(),
        ]);
    }

    public function store(Request $request): RedirectResponse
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
                return back()->withErrors(['file' => 'Use .geojson / .json or .csv']);
            }
        } catch (\Throwable $e) {
            return back()->withErrors(['file' => $e->getMessage()]);
        }

        $msg = "Import done — created {$result['created']}, updated {$result['updated']}, skipped {$result['skipped']}";
        if ($result['errors'] !== []) {
            $msg .= '. Issues: '.implode('; ', array_slice($result['errors'], 0, 5));
        }

        return redirect()->route('admin.features.index')->with('status', $msg);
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
                        'title_i18n' => ['en' => 'Example Store', 'ar' => 'متجر تجريبي'],
                        'amenity' => null,
                    ],
                    'geometry' => [
                        'type' => 'Polygon',
                        'coordinates' => [[
                            [31.36500, 30.08150],
                            [31.36520, 30.08150],
                            [31.36520, 30.08165],
                            [31.36500, 30.08165],
                            [31.36500, 30.08150],
                        ]],
                    ],
                ],
                [
                    'type' => 'Feature',
                    'properties' => [
                        'type' => 'path-network',
                        'level' => 0,
                        'title' => 'Walkway sample',
                    ],
                    'geometry' => [
                        'type' => 'LineString',
                        'coordinates' => [
                            [31.36500, 30.08155],
                            [31.36540, 30.08155],
                        ],
                    ],
                ],
                [
                    'type' => 'Feature',
                    'properties' => [
                        'type' => 'poi',
                        'level' => 0,
                        'title' => 'ATM',
                        'usecase' => 'poi',
                    ],
                    'geometry' => [
                        'type' => 'Point',
                        'coordinates' => [31.36510, 30.08158],
                    ],
                ],
            ],
        ];

        return response()->streamDownload(
            function () use ($template) {
                echo json_encode($template, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
            },
            'mall-map-template.geojson',
            ['Content-Type' => 'application/geo+json']
        );
    }

    public function templateCsv(): Response
    {
        $csv = "id,title,type,level,lng,lat,amenity_id\n".
            "poi-1,ATM,poi,0,31.36510,30.08158,\n".
            "poi-2,Entrance A,poi,0,31.36490,30.08170,\n";

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=UTF-8',
            'Content-Disposition' => 'attachment; filename="mall-map-pois-template.csv"',
        ]);
    }
}
