<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\AmenityRequest;
use App\Http\Resources\Admin\AmenityResource;
use App\Models\Amenity;
use App\Services\AmenityService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class AmenityController extends Controller
{
    public function __construct(private AmenityService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $items = Amenity::query()
            ->orderBy('title')
            ->paginate((int) $request->input('per_page', 40));

        return AmenityResource::collection($items);
    }

    public function options(): AnonymousResourceCollection
    {
        return AmenityResource::collection(Amenity::query()->orderBy('title')->get());
    }

    public function store(AmenityRequest $request): JsonResponse
    {
        $amenity = $this->service->create([
            ...$request->safe()->except('icon'),
            'icon' => $request->file('icon'),
        ]);

        return (new AmenityResource($amenity))->response()->setStatusCode(201);
    }

    public function show(Amenity $amenity): AmenityResource
    {
        return new AmenityResource($amenity);
    }

    public function update(AmenityRequest $request, Amenity $amenity): AmenityResource
    {
        $amenity = $this->service->update($amenity, [
            ...$request->safe()->except('icon'),
            'icon' => $request->file('icon'),
        ]);

        return new AmenityResource($amenity);
    }

    public function destroy(Amenity $amenity): JsonResponse
    {
        $this->service->delete($amenity);

        return response()->json(['ok' => true]);
    }
}
