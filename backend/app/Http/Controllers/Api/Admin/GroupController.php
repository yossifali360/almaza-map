<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\GroupRequest;
use App\Http\Resources\Admin\GroupResource;
use App\Models\Group;
use App\Services\GroupService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class GroupController extends Controller
{
    public function __construct(private GroupService $service) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        $items = Group::query()
            ->orderBy('sort_order')
            ->orderBy('name')
            ->paginate((int) $request->input('per_page', 40));

        return GroupResource::collection($items);
    }

    public function options(): AnonymousResourceCollection
    {
        return GroupResource::collection(
            Group::query()->orderBy('sort_order')->orderBy('name')->get()
        );
    }

    public function store(GroupRequest $request): JsonResponse
    {
        $group = $this->service->create($request->validated());

        return (new GroupResource($group))->response()->setStatusCode(201);
    }

    public function show(Group $group): GroupResource
    {
        return new GroupResource($group);
    }

    public function update(GroupRequest $request, Group $group): GroupResource
    {
        return new GroupResource($this->service->update($group, $request->validated()));
    }

    public function destroy(Group $group): JsonResponse
    {
        $this->service->delete($group);

        return response()->json(['ok' => true]);
    }
}
