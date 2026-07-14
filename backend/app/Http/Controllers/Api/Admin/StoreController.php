<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\StoreRequest;
use App\Http\Resources\Admin\StoreResource;
use App\Models\Store;
use App\Services\StoreService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class StoreController extends Controller
{
    public function __construct(private StoreService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $items = Store::query()
            ->with(['subcategory.category'])
            ->orderBy('name')
            ->paginate((int) $request->input('per_page', 40));

        return StoreResource::collection($items);
    }

    public function options(): AnonymousResourceCollection
    {
        return StoreResource::collection(
            Store::query()->with(['subcategory.category'])->orderBy('name')->get()
        );
    }

    public function store(StoreRequest $request): JsonResponse
    {
        $store = $this->service->create([
            ...$request->safe()->except('logo'),
            'logo' => $request->file('logo'),
        ]);

        return (new StoreResource($store))->response()->setStatusCode(201);
    }

    public function show(Store $store): StoreResource
    {
        return new StoreResource($store->load(['subcategory.category']));
    }

    public function update(StoreRequest $request, Store $store): StoreResource
    {
        $store = $this->service->update($store, [
            ...$request->safe()->except('logo'),
            'logo' => $request->file('logo'),
        ]);

        return new StoreResource($store);
    }

    public function destroy(Store $store): JsonResponse
    {
        $this->service->delete($store);

        return response()->json(['ok' => true]);
    }
}
