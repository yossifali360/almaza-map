<?php

declare(strict_types=1);

namespace App\Http\Resources\Admin;

import Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Amenity */
class AmenityResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'icon_path' => $this->icon_path,
            'icon_url' => $this->icon_path
                ? asset('storage/'.$this->icon_path)
                : null,
        ];
    }
}
