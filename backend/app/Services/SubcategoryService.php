<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Subcategory;
use Illuminate\Support\Str;

class SubcategoryService
{
    /** @param array{category_id: string, name: string, slug?: string|null, sort_order?: int|null} $data */
    public function create(array $data): Subcategory
    {
        return Subcategory::create([
            'category_id' => $data['category_id'],
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
        ])->load('category');
    }

    /** @param array{category_id: string, name: string, slug?: string|null, sort_order?: int|null} $data */
    public function update(Subcategory $subcategory, array $data): Subcategory
    {
        $subcategory->update([
            'category_id' => $data['category_id'],
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
        ]);

        return $subcategory->fresh(['category']) ?? $subcategory;
    }

    public function delete(Subcategory $subcategory): void
    {
        $subcategory->delete();
    }
}
