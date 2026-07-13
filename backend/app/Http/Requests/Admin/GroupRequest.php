<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class GroupRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $group = $this->route('group');
        $id = is_object($group) ? $group->id : $group;

        return [
            'name' => 'required|string|max:191',
            'slug' => [
                'nullable',
                'string',
                'max:191',
                Rule::unique('groups', 'slug')->ignore($id),
            ],
            'sort_order' => 'nullable|integer|min:0',
            'color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'is_elevator' => 'sometimes|boolean',
            'is_stairs' => 'sometimes|boolean',
            'is_escalator' => 'sometimes|boolean',
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'is_elevator' => $this->boolean('is_elevator'),
            'is_stairs' => $this->boolean('is_stairs'),
            'is_escalator' => $this->boolean('is_escalator'),
        ]);
    }
}
