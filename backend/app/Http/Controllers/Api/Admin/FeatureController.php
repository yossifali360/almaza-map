<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\FeatureRequest;
use App\Http\Resources\Admin\FeatureResource;
use App\Models\MapFeature;
use App\Services\FeatureService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class FeatureController extends Controller
{
    public function __construct(private FeatureService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        return FeatureResource::collection($this->service->paginate($request));
    }

    public function meta(): JsonResponse
    {
        return response()->json([
            'types' => $this->service->featureTypes(),
            'distinct_types' => MapFeature::query()->select('type')->distinct()->orderBy('type')->pluck('type'),
        ]);
    }

    public function store(FeatureRequest $request): JsonResponse
    {
        $feature = $this->service->create($request->validated());

        return (new FeatureResource($feature))->response()->setStatusCode(201);
    }

    public function show(MapFeature $feature): FeatureResource
    {
        return new FeatureResource($feature->load('store.group'));
    }

    public function update(FeatureRequest $request, MapFeature $feature): FeatureResource
    {
        return new FeatureResource($this->service->update($feature, $request->validated()));
    }

    public function destroy(MapFeature $feature): JsonResponse
    {
        $this->service->delete($feature);

        return response()->json(['ok' => true]);
    }
}
