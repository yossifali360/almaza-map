<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\FacilityRequest;
use App\Http\Resources\Admin\FacilityResource;
use App\Models\Facility;
use App\Services\FacilityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class FacilityController extends Controller
{
    public function __construct(private FacilityService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $items = Facility::query()
            ->orderBy('sort_order')
            ->orderBy('name')
            ->paginate((int) $request->input('per_page', 40));

        return FacilityResource::collection($items);
    }

    public function options(): AnonymousResourceCollection
    {
        return FacilityResource::collection(
            Facility::query()->orderBy('sort_order')->orderBy('name')->get()
        );
    }

    public function store(FacilityRequest $request): JsonResponse
    {
        $facility = $this->service->create([
            ...$request->safe()->except('icon'),
            'icon' => $request->file('icon'),
        ]);

        return (new FacilityResource($facility))->response()->setStatusCode(201);
    }

    public function show(Facility $facility): FacilityResource
    {
        return new FacilityResource($facility);
    }

    public function update(FacilityRequest $request, Facility $facility): FacilityResource
    {
        $facility = $this->service->update($facility, [
            ...$request->safe()->except('icon'),
            'icon' => $request->file('icon'),
        ]);

        return new FacilityResource($facility);
    }

    public function destroy(Facility $facility): JsonResponse
    {
        $this->service->delete($facility);

        return response()->json(['ok' => true]);
    }
}
