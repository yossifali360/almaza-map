<?php

declare(strict_types=1);

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SubcategoryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        $subcategory = $this->route('subcategory');
        $id = is_object($subcategory) ? $subcategory->id : $subcategory;
        $categoryId = $this->input('category_id');

        return [
            'category_id' => 'required|exists:categories,id',
            'name' => 'required|string|max:191',
            'slug' => [
                'nullable',
                'string',
                'max:191',
                Rule::unique('subcategories', 'slug')
                    ->where(fn ($q) => $q->where('category_id', $categoryId))
                    ->ignore($id),
            ],
            'sort_order' => 'nullable|integer|min:0',
        ];
    }
}
