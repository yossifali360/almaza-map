<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class AmenityRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $amenity = $this->route('amenity');
        $id = is_object($amenity) ? $amenity->id : $amenity;

        return [
            'id' => $this->isMethod('post')
                ? 'nullable|string|max:191|unique:amenities,id'
                : 'prohibited',
            'title' => 'required|string|max:191',
            'icon' => 'nullable|image|max:2048',
        ];
    }
}
