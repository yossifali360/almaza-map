<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\FloorRequest;
use App\Http\Resources\Admin\FloorResource;
use App\Models\Floor;
use App\Services\FloorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class FloorController extends Controller
{
    public function __construct(private FloorService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $items = Floor::query()
            ->with('place')
            ->orderByDesc('level')
            ->paginate((int) $request->input('per_page', 30));

        return FloorResource::collection($items);
    }

    public function options(): AnonymousResourceCollection
    {
        return FloorResource::collection(
            Floor::query()->orderByDesc('level')->get()
        );
    }

    public function store(FloorRequest $request): JsonResponse
    {
        $floor = $this->service->create($request->validated())->load('place');

        return (new FloorResource($floor))->response()->setStatusCode(201);
    }

    public function show(Floor $floor): FloorResource
    {
        return new FloorResource($floor->load('place'));
    }

    public function update(FloorRequest $request, Floor $floor): FloorResource
    {
        return new FloorResource($this->service->update($floor, $request->validated()));
    }

    public function destroy(Floor $floor): JsonResponse
    {
        $this->service->delete($floor);

        return response()->json(['ok' => true]);
    }
}
