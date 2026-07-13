<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class FeatureRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'id' => $this->isMethod('post') ? 'nullable|string|max:191' : 'prohibited',
            'type' => $this->isMethod('post') ? 'required|string|max:64' : 'sometimes|required|string|max:64',
            'class' => 'nullable|string|max:64',
            'level' => 'nullable|numeric',
            'floor_id' => 'nullable|exists:floors,id',
            'store_id' => 'nullable|exists:stores,id',
            'title' => 'nullable|string|max:191',
            'title_i18n' => 'nullable|array',
            'amenity_id' => 'nullable|string|exists:amenities,id',
            'usecase' => 'nullable|string|max:64',
            'visibility' => 'nullable|string|max:64',
            'placement_status' => 'nullable|in:unplaced,placed',
            'x' => 'nullable|numeric',
            'y' => 'nullable|numeric',
            'geometry' => 'nullable|array',
            'metadata' => 'nullable|array',
            'metadata.logo' => 'nullable|array',
            'metadata.logo.lng' => 'nullable|numeric',
            'metadata.logo.lat' => 'nullable|numeric',
            'metadata.logo.size' => 'nullable|numeric|min:0.05|max:3',
            'metadata.logo.corners' => 'nullable|array|size:4',
            'metadata.logo.corners.*' => 'array|size:2',
            'metadata.logo.corners.*.*' => 'numeric',
            'metadata.is_elevator' => 'nullable|boolean',
            'metadata.is_stairs' => 'nullable|boolean',
            'metadata.is_escalator' => 'nullable|boolean',
            'properties_extra' => 'nullable|array',
        ];
    }
}
