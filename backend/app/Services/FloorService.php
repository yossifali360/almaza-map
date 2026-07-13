<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Floor;
use Illuminate\Support\Str;

class FloorService
{
    /** @param array<string, mixed> $data */
    public function create(array $data): Floor
    {
        $data['id'] = ($data['id'] ?? null) ?: (string) Str::uuid();

        return Floor::create($data);
    }

    /** @param array<string, mixed> $data */
    public function update(Floor $floor, array $data): Floor
    {
        unset($data['id']);
        $floor->update($data);

        return $floor->fresh(['place']) ?? $floor;
    }

    public function delete(Floor $floor): void
    {
        $floor->delete();
    }
}
