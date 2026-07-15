<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\PlaceRequest;
use App\Http\Resources\Admin\PlaceResource;
use App\Models\Place;
use App\Services\PlaceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PlaceController extends Controller
{
    public function __construct(private PlaceService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $items = Place::query()
            ->orderBy('name')
            ->paginate((int) $request->input('per_page', 30));

        return PlaceResource::collection($items);
    }

    public function options(): AnonymousResourceCollection
    {
        return PlaceResource::collection(Place::query()->orderBy('name')->get());
    }

    public function store(PlaceRequest $request): JsonResponse
    {
        $place = $this->service->create($request->validated());

        return (new PlaceResource($place))->response()->setStatusCode(201);
    }

    public function show(Place $place): PlaceResource
    {
        return new PlaceResource($place);
    }

    public function update(PlaceRequest $request, Place $place): PlaceResource
    {
        return new PlaceResource($this->service->update($place, $request->validated()));
    }

    public function destroy(Place $place): JsonResponse
    {
        $this->service->delete($place);

        return response()->json(['ok' => true]);
    }
}
