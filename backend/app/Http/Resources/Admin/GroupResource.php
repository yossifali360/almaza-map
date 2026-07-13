<?php

declare(strict_types=1);

namespace App\Http\Resources\Admin;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Group */
class GroupResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'sort_order' => $this->sort_order,
            'color' => $this->color ?: '#00C1D5',
            'is_elevator' => (bool) $this->is_elevator,
            'is_stairs' => (bool) $this->is_stairs,
            'is_escalator' => (bool) $this->is_escalator,
        ];
    }
}
