<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Group;
use Illuminate\Support\Str;

class GroupService
{
    /**
     * Keep level-changer flags mutually exclusive.
     *
     * @param  array{name: string, slug?: string|null, sort_order?: int|null, color?: string|null, is_elevator?: bool, is_stairs?: bool, is_escalator?: bool}  $data
     * @return array{name: string, slug: string, sort_order: int, color: string, is_elevator: bool, is_stairs: bool, is_escalator: bool}
     */
    private function normalize(array $data, ?Group $existing = null): array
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
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
            'color' => $data['color'] ?? $existing?->color ?? '#00C1D5',
            'is_elevator' => $isElevator,
            'is_stairs' => $isStairs,
            'is_escalator' => $isEscalator,
        ];
    }

    /** @param array{name: string, slug?: string|null, sort_order?: int|null, color?: string|null, is_elevator?: bool, is_stairs?: bool, is_escalator?: bool} $data */
    public function create(array $data): Group
    {
        return Group::create($this->normalize($data));
    }

    /** @param array{name: string, slug?: string|null, sort_order?: int|null, color?: string|null, is_elevator?: bool, is_stairs?: bool, is_escalator?: bool} $data */
    public function update(Group $group, array $data): Group
    {
        $group->update($this->normalize($data, $group));

        return $group;
    }

    public function delete(Group $group): void
    {
        $group->delete();
    }
}
