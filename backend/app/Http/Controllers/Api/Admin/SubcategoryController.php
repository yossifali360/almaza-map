<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\SubcategoryRequest;
use App\Http\Resources\Admin\SubcategoryResource;
use App\Models\Subcategory;
use App\Services\SubcategoryService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class SubcategoryController extends Controller
{
    public function __construct(private SubcategoryService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $q = Subcategory::query()->with('category');

        if ($request->filled('category_id')) {
            $q->where('category_id', $request->string('category_id'));
        }

        $items = $q->orderBy('sort_order')->orderBy('name')
            ->paginate((int) $request->input('per_page', 40));

        return SubcategoryResource::collection($items);
    }

    public function options(Request $request): AnonymousResourceCollection
    {
        $q = Subcategory::query()->with('category');

        if ($request->filled('category_id')) {
            $q->where('category_id', $request->string('category_id'));
        }

        return SubcategoryResource::collection(
            $q->orderBy('sort_order')->orderBy('name')->get()
        );
    }

    public function store(SubcategoryRequest $request): JsonResponse
    {
        $subcategory = $this->service->create($request->validated());

        return (new SubcategoryResource($subcategory))->response()->setStatusCode(201);
    }

    public function show(Subcategory $subcategory): SubcategoryResource
    {
        return new SubcategoryResource($subcategory->load('category'));
    }

    public function update(SubcategoryRequest $request, Subcategory $subcategory): SubcategoryResource
    {
        return new SubcategoryResource($this->service->update($subcategory, $request->validated()));
    }

    public function destroy(Subcategory $subcategory): JsonResponse
    {
        $this->service->delete($subcategory);

        return response()->json(['ok' => true]);
    }
}
