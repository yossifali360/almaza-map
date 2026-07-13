<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Amenity;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class AmenityService
{
    /** @param array{id?: string|null, title: string, icon?: UploadedFile|null} $data */
    public function create(array $data): Amenity
    {
        $id = ($data['id'] ?? null) ?: (string) Str::uuid();
        $iconPath = null;
        if (! empty($data['icon']) && $data['icon'] instanceof UploadedFile) {
            $iconPath = $data['icon']->storeAs(
                'amenities',
                Str::slug(str_replace(':', '_', $id)).'.png',
                'public'
            );
        }

        return Amenity::create([
            'id' => $id,
            'title' => $data['title'],
            'icon_path' => $iconPath,
        ]);
    }

    /** @param array{title: string, icon?: UploadedFile|null} $data */
    public function update(Amenity $amenity, array $data): Amenity
    {
        if (! empty($data['icon']) && $data['icon'] instanceof UploadedFile) {
            if ($amenity->icon_path) {
                Storage::disk('public')->delete($amenity->icon_path);
            }
            $amenity->icon_path = $data['icon']->storeAs(
                'amenities',
                Str::slug(str_replace(':', '_', $amenity->id)).'.png',
                'public'
            );
        }
        $amenity->title = $data['title'];
        $amenity->save();

        return $amenity;
    }

    public function delete(Amenity $amenity): void
    {
        if ($amenity->icon_path) {
            Storage::disk('public')->delete($amenity->icon_path);
        }
        $amenity->delete();
    }
}
