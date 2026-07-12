<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Floor;
use App\Models\Place;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\View\View;

class FloorController extends Controller
{
    public function index(): View
    {
        return view('admin.floors.index', [
            'floors' => Floor::query()->with('place')->orderByDesc('level')->paginate(30),
        ]);
    }

    public function create(): View
    {
        return view('admin.floors.form', [
            'floor' => new Floor(['level' => 0]),
            'places' => Place::orderBy('name')->get(),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $this->validated($request);
        $data['id'] = $data['id'] ?: (string) Str::uuid();
        Floor::create($data);

        return redirect()->route('admin.floors.index')->with('status', 'Floor created');
    }

    public function edit(Floor $floor): View
    {
        return view('admin.floors.form', [
            'floor' => $floor,
            'places' => Place::orderBy('name')->get(),
        ]);
    }

    public function update(Request $request, Floor $floor): RedirectResponse
    {
        $data = $this->validated($request, $floor->id);
        unset($data['id']);
        $floor->update($data);

        return redirect()->route('admin.floors.index')->with('status', 'Floor updated');
    }

    public function destroy(Floor $floor): RedirectResponse
    {
        $floor->delete();

        return redirect()->route('admin.floors.index')->with('status', 'Floor deleted');
    }

    private function validated(Request $request, ?string $id = null): array
    {
        $data = $request->validate([
            'id' => 'nullable|string|max:64',
            'place_id' => 'required|exists:places,id',
            'level' => 'required|numeric',
            'name' => 'required|string|max:191',
            'floorplan_image_url' => 'nullable|string|max:500',
            'anchors_json' => 'nullable|string',
            'metadata_json' => 'nullable|string',
        ]);

        $anchors = null;
        if (! empty($data['anchors_json'])) {
            $anchors = json_decode($data['anchors_json'], true);
            if (! is_array($anchors)) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'anchors_json' => 'Invalid JSON',
                ]);
            }
        }

        $metadata = null;
        if (! empty($data['metadata_json'])) {
            $metadata = json_decode($data['metadata_json'], true);
            if (! is_array($metadata)) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'metadata_json' => 'Invalid JSON',
                ]);
            }
        }

        return [
            'id' => $data['id'] ?? $id,
            'place_id' => $data['place_id'],
            'level' => $data['level'],
            'name' => $data['name'],
            'floorplan_image_url' => $data['floorplan_image_url'] ?? null,
            'anchors' => $anchors,
            'metadata' => $metadata,
        ];
    }
}
