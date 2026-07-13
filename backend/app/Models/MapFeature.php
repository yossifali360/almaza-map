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
        'store_id',
        'title',
        'title_i18n',
        'amenity_id',
        'usecase',
        'visibility',
        'placement_status',
        'x',
        'y',
        'geometry',
        'cad_geometry',
        'metadata',
        'properties_extra',
    ];

    protected function casts(): array
    {
        return [
            'level' => 'float',
            'x' => 'float',
            'y' => 'float',
            'title_i18n' => 'array',
            'geometry' => 'array',
            'cad_geometry' => 'array',
            'metadata' => 'array',
            'properties_extra' => 'array',
        ];
    }

    public function floor(): BelongsTo
    {
        return $this->belongsTo(Floor::class);
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function amenity(): BelongsTo
    {
        return $this->belongsTo(Amenity::class, 'amenity_id');
    }

    public function scopePlaced($query)
    {
        return $query->where('placement_status', 'placed')->whereNotNull('geometry');
    }

    public function getRouteKey(): mixed
    {
        return rawurlencode((string) $this->getKey());
    }

    public function resolveRouteBinding($value, $field = null): ?static
    {
        $value = rawurldecode((string) $value);

        return $this->where($field ?? $this->getRouteKeyName(), $value)->first();
    }

    public static function makeId(?string $existing = null): string
    {
        return $existing ?: (string) Str::uuid();
    }

    public function toGeoJsonFeature(): array
    {
        $this->loadMissing('store.group');

        $logoMeta = is_array($this->metadata['logo'] ?? null) ? $this->metadata['logo'] : [];
        $logoUrl = $this->store?->logo_path ? '/storage/'.$this->store->logo_path : null;
        $logoCorners = null;
        if (isset($logoMeta['corners']) && is_array($logoMeta['corners']) && count($logoMeta['corners']) === 4) {
            $logoCorners = $logoMeta['corners'];
        }

        $type = (string) ($this->type ?: 'shop');
        $group = $this->store?->group;
        $isElevator = (bool) ($group?->is_elevator);
        $isStairs = (bool) ($group?->is_stairs);
        $isEscalator = (bool) ($group?->is_escalator);
        // Don't rewrite structural types from group flags
        if (! in_array($type, ['walkable', 'path-network', 'routing', 'poi', 'floor', 'gate'], true)) {
            if ($isElevator) {
                $type = 'elevator';
            } elseif ($isStairs) {
                $type = 'stairs';
            } elseif ($isEscalator) {
                $type = 'escalator';
            }
        }

        $properties = array_filter([
            'id' => $this->id,
            'type' => $type,
            'class' => $this->class,
            'level' => $this->level,
            'floor_id' => $this->floor_id,
            'store_id' => $this->store_id,
            'store_name' => $this->store?->name,
            'group_id' => $this->store?->group_id,
            'group_name' => $group?->name,
            'color' => $group?->color ?: '#00C1D5',
            'title' => $this->title ?: $this->store?->name,
            'title_i18n' => $this->title_i18n,
            'amenity' => $this->amenity_id ?: $this->store?->amenity_id,
            'usecase' => $this->usecase,
            'visibility' => $this->visibility,
            'placement_status' => $this->placement_status,
            'x' => $this->x,
            'y' => $this->y,
            'is_elevator' => $isElevator ?: null,
            'is_stairs' => $isStairs ?: null,
            'is_escalator' => $isEscalator ?: null,
            'logo_url' => $logoUrl,
            'logo_lng' => $logoMeta['lng'] ?? $this->x,
            'logo_lat' => $logoMeta['lat'] ?? $this->y,
            'logo_size' => $logoMeta['size'] ?? 0.45,
            'logo_corners' => $logoCorners,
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
