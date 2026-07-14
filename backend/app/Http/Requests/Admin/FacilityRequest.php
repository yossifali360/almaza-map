<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class FacilityRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $facility = $this->route('facility');
        $id = is_object($facility) ? $facility->id : $facility;

        return [
            'name' => 'required|string|max:191',
            'slug' => [
                'nullable',
                'string',
                'max:191',
                Rule::unique('facilities', 'slug')->ignore($id),
            ],
            'sort_order' => 'nullable|integer|min:0',
            'description' => 'nullable|string|max:2000',
            'icon' => 'nullable|image|max:2048',
        ];
    }
}
