<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\DxfImport;
use App\Models\Floor;
use App\Services\DxfImportService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class DxfImportController extends Controller
{
    public function __construct(private DxfImportService $service) {}

    public function index(): View
    {
        return view('admin.dxf.index', [
            'imports' => DxfImport::query()->latest()->paginate(20),
        ]);
    }

    public function create(): View
    {
        return view('admin.dxf.create', [
            'floors' => Floor::orderByDesc('level')->get(),
            'featureTypes' => [
                'skip', 'shop', 'shop-booth', 'dining', 'entertainment', 'facilities',
                'elevator', 'poi', 'floor', 'path-network', 'parking_bays0',
            ],
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'dxf' => 'required|file|max:51200',
            'floor_id' => 'nullable|exists:floors,id',
            'level' => 'nullable|numeric',
        ]);

        $file = $request->file('dxf');
        $ext = strtolower($file->getClientOriginalExtension());
        if ($ext !== 'dxf') {
            return back()->withErrors(['dxf' => 'Only .dxf files are accepted']);
        }

        $stored = $file->store('dxf', 'local');
        $floor = ! empty($data['floor_id']) ? Floor::find($data['floor_id']) : null;
        $level = $data['level'] ?? $floor?->level;

        $absolute = \Storage::disk('local')->path($stored);
        $preview = $this->service->previewFromPath($absolute);

        $filename = $file->getClientOriginalName();
        if (! mb_check_encoding($filename, 'UTF-8')) {
            $filename = mb_scrub($filename, 'UTF-8');
        }

        $import = DxfImport::create([
            'filename' => $filename,
            'stored_path' => $stored,
            'floor_id' => $floor?->id,
            'level' => $level,
            'preview' => $preview,
            'status' => 'preview',
        ]);

        return redirect()->route('admin.dxf.map', $import);
    }

    public function map(DxfImport $dxf): View
    {
        $floor = $dxf->floor;

        return view('admin.dxf.map', [
            'import' => $dxf,
            'floor' => $floor,
            'featureTypes' => [
                'skip', 'shop', 'shop-booth', 'dining', 'entertainment', 'facilities',
                'elevator', 'poi', 'floor', 'path-network', 'parking_bays0',
            ],
            'defaultOrigin' => [
                'lng' => 31.365422,
                'lat' => 30.081438,
            ],
        ]);
    }

    public function commit(Request $request, DxfImport $dxf): RedirectResponse
    {
        $data = $request->validate([
            'layer_mapping' => 'required|array',
            'layer_mapping.*' => 'nullable|string|max:64',
            'geo_mode' => 'required|in:blank,origin_scale,anchors',
            'origin_x' => 'nullable|numeric',
            'origin_y' => 'nullable|numeric',
            'origin_lng' => 'nullable|numeric',
            'origin_lat' => 'nullable|numeric',
            'meters_per_unit' => 'nullable|numeric',
            'rotation_deg' => 'nullable|numeric',
        ]);

        $georeference = [
            'mode' => $data['geo_mode'],
            'origin_x' => (float) ($data['origin_x'] ?? 0),
            'origin_y' => (float) ($data['origin_y'] ?? 0),
            'origin_lng' => (float) ($data['origin_lng'] ?? 31.365422),
            'origin_lat' => (float) ($data['origin_lat'] ?? 30.081438),
            'meters_per_unit' => (float) ($data['meters_per_unit'] ?? 1),
            'rotation_deg' => (float) ($data['rotation_deg'] ?? 0),
        ];

        if ($data['geo_mode'] === 'anchors' && $dxf->floor?->anchors) {
            $georeference['anchors'] = $dxf->floor->anchors;
        }

        try {
            $count = $this->service->commit($dxf, $data['layer_mapping'], $georeference);
        } catch (\Throwable $e) {
            $dxf->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);

            return back()->withErrors(['commit' => $e->getMessage()]);
        }

        return redirect()
            ->route('admin.dxf.index')
            ->with('status', "Imported {$count} features from {$dxf->filename}");
    }
}
