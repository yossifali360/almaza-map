<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Category;
use Illuminate\Support\Str;

class CategoryService
{
    /** @param array{name: string, slug?: string|null, sort_order?: int|null} $data */
    public function create(array $data): Category
    {
        return Category::create([
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
        ]);
    }

    /** @param array{name: string, slug?: string|null, sort_order?: int|null} $data */
    public function update(Category $category, array $data): Category
    {
        $category->update([
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
        ]);

        return $category;
    }

    public function delete(Category $category): void
    {
        $category->delete();
    }
}
