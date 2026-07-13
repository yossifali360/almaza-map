<?php

declare(strict_types=1);

namespace App\Http\Resources\Admin;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Store */
class StoreResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'group_id' => $this->group_id,
            'name' => $this->name,
            'title_i18n' => $this->title_i18n,
            'amenity_id' => $this->amenity_id,
            'logo_path' => $this->logo_path,
            'logo_url' => $this->logo_path
                ? asset('storage/'.$this->logo_path)
                : null,
            'group' => $this->whenLoaded('group', fn () => [
                'id' => $this->group?->id,
                'name' => $this->group?->name,
            ]),
            'amenity' => $this->whenLoaded('amenity', fn () => [
                'id' => $this->amenity?->id,
                'title' => $this->amenity?->title,
            ]),
        ];
    }
}
