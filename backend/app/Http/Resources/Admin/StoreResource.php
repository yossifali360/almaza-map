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
            'subcategory_id' => $this->subcategory_id,
            'name' => $this->name,
            'title_i18n' => $this->title_i18n,
            'logo_path' => $this->logo_path,
            'logo_url' => $this->logo_path
                ? asset('storage/'.$this->logo_path)
                : null,
            'subcategory' => $this->whenLoaded('subcategory', fn () => [
                'id' => $this->subcategory?->id,
                'name' => $this->subcategory?->name,
                'category_id' => $this->subcategory?->category_id,
                'category' => $this->subcategory?->relationLoaded('category')
                    ? [
                        'id' => $this->subcategory->category?->id,
                        'name' => $this->subcategory->category?->name,
                    ]
                    : null,
            ]),
        ];
    }
}
