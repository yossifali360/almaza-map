<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class StoreRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'group_id' => 'required|exists:groups,id',
            'name' => 'required|string|max:191',
            'amenity_id' => 'nullable|string|exists:amenities,id',
            'title_i18n' => 'nullable|array',
            'logo' => 'nullable|image|max:2048',
        ];
    }
}
