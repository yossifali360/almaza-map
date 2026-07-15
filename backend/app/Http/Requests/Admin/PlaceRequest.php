<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;

class PlaceRequest extends FormRequest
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
            'name' => 'required|string|max:191',
            'address' => 'nullable|string|max:500',
            'lat' => 'required_without:location.lat|nullable|numeric|between:-90,90',
            'lng' => 'required_without:location.lng|nullable|numeric|between:-180,180',
            'location' => 'nullable|array',
            'location.lat' => 'required_without:lat|nullable|numeric|between:-90,90',
            'location.lng' => 'required_without:lng|nullable|numeric|between:-180,180',
            'metadata' => 'nullable|array',
        ];
    }
}
