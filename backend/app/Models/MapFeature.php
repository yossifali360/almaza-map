<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

class MapFeature extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'type',
        'class',
        'level',
        'floor_id',
        'title',
        'title_i18n',
        'amenity_id',
        'usecase',
        'visibility',
        'geometry',
        'metadata',
        'properties_extra',
    ];

    protected function casts(): array
    {
        return [
            'level' => 'float',
            'title_i18n' => 'array',
            'geometry' => 'array',
            'metadata' => 'array',
            'properties_extra' => 'array',
        ];
    }

    public function floor(): BelongsTo
    {
        return $this->belongsTo(Floor::class);
    }

    public function amenity(): BelongsTo
    {
        return $this->belongsTo(Amenity::class, 'amenity_id');
    }

    public static function makeId(?string $existing = null): string
    {
        return $existing ?: (string) Str::uuid();
    }

    public function toGeoJsonFeature(): array
    {
        $properties = array_filter([
            'id' => $this->id,
            'type' => $this->type,
            'class' => $this->class,
            'level' => $this->level,
            'floor_id' => $this->floor_id,
            'title' => $this->title,
            'title_i18n' => $this->title_i18n,
            'amenity' => $this->amenity_id,
            'usecase' => $this->usecase,
            'visibility' => $this->visibility,
            'metadata' => $this->metadata,
        ], fn ($v) => $v !== null && $v !== '');

        if (is_array($this->properties_extra)) {
            $properties = array_merge($this->properties_extra, $properties);
        }

        return [
            'type' => 'Feature',
            'id' => $this->id,
            'geometry' => $this->geometry,
            'properties' => $properties,
        ];
    }
}
