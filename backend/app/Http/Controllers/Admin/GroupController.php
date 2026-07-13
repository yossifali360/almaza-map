<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Group;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\View\View;

class GroupController extends Controller
{
    public function index(): View
    {
        return view('admin.groups.index', [
            'groups' => Group::query()->orderBy('sort_order')->orderBy('name')->paginate(40),
        ]);
    }

    public function create(): View
    {
        return view('admin.groups.form', ['group' => new Group(['sort_order' => 0, 'color' => '#00C1D5'])]);
    }

    public function store(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:191',
            'slug' => 'nullable|string|max:191|unique:groups,slug',
            'sort_order' => 'nullable|integer|min:0',
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'is_elevator' => 'sometimes|boolean',
            'is_stairs' => 'sometimes|boolean',
            'is_escalator' => 'sometimes|boolean',
        ]);

        $flags = $this->normalizeLevelChangerFlags($data);

        Group::create([
            'name' => $data['name'],
            'slug' => $data['slug'] ?: Str::slug($data['name']),
            'sort_order' => $data['sort_order'] ?? 0,
            'color' => $data['color'] ?? '#00C1D5',
            ...$flags,
        ]);

        return redirect()->route('admin.groups.index')->with('status', 'Group created');
    }

    public function edit(Group $group): View
    {
        return view('admin.groups.form', compact('group'));
    }

    public function update(Request $request, Group $group): RedirectResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:191',
            'slug' => 'nullable|string|max:191|unique:groups,slug,'.$group->id,
            'sort_order' => 'nullable|integer|min:0',
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'is_elevator' => 'sometimes|boolean',
            'is_stairs' => 'sometimes|boolean',
            'is_escalator' => 'sometimes|boolean',
        ]);

        $flags = $this->normalizeLevelChangerFlags($data);

        $group->update([
            'name' => $data['name'],
            'slug' => $data['slug'] ?: Str::slug($data['name']),
            'sort_order' => $data['sort_order'] ?? 0,
            'color' => $data['color'] ?? $group->color ?? '#00C1D5',
            ...$flags,
        ]);

        return redirect()->route('admin.groups.index')->with('status', 'Group updated');
    }

    public function destroy(Group $group): RedirectResponse
    {
        $group->delete();

        return redirect()->route('admin.groups.index')->with('status', 'Group deleted');
    }

    /** @param array<string, mixed> $data
     *  @return array{is_elevator: bool, is_stairs: bool, is_escalator: bool}
     */
    private function normalizeLevelChangerFlags(array $data): array
    {
        $isElevator = (bool) ($data['is_elevator'] ?? false);
        $isStairs = (bool) ($data['is_stairs'] ?? false);
        $isEscalator = (bool) ($data['is_escalator'] ?? false);
        if ($isElevator) {
            $isStairs = false;
            $isEscalator = false;
        } elseif ($isStairs) {
            $isEscalator = false;
        }

        return [
            'is_elevator' => $isElevator,
            'is_stairs' => $isStairs,
            'is_escalator' => $isEscalator,
        ];
    }
}
