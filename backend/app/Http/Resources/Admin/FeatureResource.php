<?php

declare(strict_types=1);

namespace App\Http\Resources\Admin;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\MapFeature */
class FeatureResource extends JsonResource
{
    /** @return array<string, mixed> */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type,
            'class' => $this->class,
            'level' => $this->level,
            'floor_id' => $this->floor_id,
            'store_id' => $this->store_id,
            'title' => $this->title,
            'title_i18n' => $this->title_i18n,
            'amenity_id' => $this->amenity_id,
            'usecase' => $this->usecase,
            'visibility' => $this->visibility,
            'placement_status' => $this->placement_status,
            'x' => $this->x,
            'y' => $this->y,
            'geometry' => $this->geometry,
            'cad_geometry' => $this->cad_geometry,
            'metadata' => $this->metadata,
            'properties_extra' => $this->properties_extra,
            'store' => $this->whenLoaded('store', fn () => [
                'id' => $this->store?->id,
                'name' => $this->store?->name,
                'group_id' => $this->store?->group_id,
                'group_name' => $this->store?->group?->name,
            ]),
            'geojson' => $this->when(
                $request->boolean('as_geojson'),
                fn () => $this->toGeoJsonFeature()
            ),
        ];
    }
}
