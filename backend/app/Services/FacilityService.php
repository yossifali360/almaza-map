<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Facility;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class FacilityService
{
    /** @param array{name: string, slug?: string|null, sort_order?: int|null, description?: string|null, icon?: UploadedFile|null} $data */
    public function create(array $data): Facility
    {
        $iconPath = null;
        if (! empty($data['icon']) && $data['icon'] instanceof UploadedFile) {
            $iconPath = $data['icon']->storeAs('facilities', Str::uuid().'.png', 'public');
        }

        return Facility::create([
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
            'description' => $data['description'] ?? null,
            'icon_path' => $iconPath,
        ]);
    }

    /** @param array{name: string, slug?: string|null, sort_order?: int|null, description?: string|null, icon?: UploadedFile|null} $data */
    public function update(Facility $facility, array $data): Facility
    {
        $payload = [
            'name' => $data['name'],
            'slug' => ($data['slug'] ?? null) ?: Str::slug($data['name']),
            'sort_order' => (int) ($data['sort_order'] ?? 0),
            'description' => $data['description'] ?? null,
        ];

        if (! empty($data['icon']) && $data['icon'] instanceof UploadedFile) {
            if ($facility->icon_path) {
                Storage::disk('public')->delete($facility->icon_path);
            }
            $payload['icon_path'] = $data['icon']->storeAs('facilities', Str::uuid().'.png', 'public');
        }

        $facility->update($payload);

        return $facility->fresh() ?? $facility;
    }

    public function delete(Facility $facility): void
    {
        if ($facility->icon_path) {
            Storage::disk('public')->delete($facility->icon_path);
        }
        $facility->delete();
    }
}
