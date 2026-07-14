<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Store;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class StoreService
{
    /** @param array<string, mixed> $data */
    public function create(array $data): Store
    {
        $logoPath = null;
        if (! empty($data['logo']) && $data['logo'] instanceof UploadedFile) {
            $logoPath = $data['logo']->storeAs('stores', Str::uuid().'.png', 'public');
        }
        unset($data['logo']);

        return Store::create([
            ...$data,
            'logo_path' => $logoPath,
        ])->load(['subcategory.category']);
    }

    /** @param array<string, mixed> $data */
    public function update(Store $store, array $data): Store
    {
        if (! empty($data['logo']) && $data['logo'] instanceof UploadedFile) {
            if ($store->logo_path) {
                Storage::disk('public')->delete($store->logo_path);
            }
            $data['logo_path'] = $data['logo']->storeAs('stores', Str::uuid().'.png', 'public');
        }
        unset($data['logo']);
        $store->update($data);

        return $store->fresh(['subcategory.category']) ?? $store;
    }

    public function delete(Store $store): void
    {
        if ($store->logo_path) {
            Storage::disk('public')->delete($store->logo_path);
        }
        $store->delete();
    }
}
