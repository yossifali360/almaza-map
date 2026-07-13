<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class FloorRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'id' => $this->isMethod('post') ? 'nullable|string|max:64' : 'prohibited',
            'place_id' => 'required|exists:places,id',
            'level' => 'required|numeric',
            'name' => 'required|string|max:191',
            'floorplan_image_url' => 'nullable|string|max:500',
            'anchors' => 'nullable|array',
            'metadata' => 'nullable|array',
        ];
    }
}
