<?php

declare(strict_types=1);

namespace App\Http\Resources\Admin;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Floor */
class FloorResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'place_id' => $this->place_id,
            'level' => $this->level,
            'name' => $this->name,
            'floorplan_image_url' => $this->floorplan_image_url,
            'anchors' => $this->anchors,
            'metadata' => $this->metadata,
            'place' => $this->whenLoaded('place', fn () => [
                'id' => $this->place?->id,
                'name' => $this->place?->name,
            ]),
        ];
    }
}
