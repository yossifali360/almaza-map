<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Floor extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'place_id',
        'level',
        'name',
        'floorplan_image_url',
        'anchors',
        'metadata',
    ];

    protected function casts(): array
    {
        return [
            'level' => 'float',
            'anchors' => 'array',
            'metadata' => 'array',
        ];
    }

    public function place(): BelongsTo
    {
        return $this->belongsTo(Place::class);
    }

    public function features(): HasMany
    {
        return $this->hasMany(MapFeature::class, 'floor_id');
    }

    public function toApiArray(): array
    {
        return [
            'id' => $this->id,
            'place_id' => $this->place_id,
            'level' => $this->level,
            'name' => $this->name,
            'floorplan_image_url' => $this->floorplan_image_url ?? '',
            'anchors' => $this->anchors,
            'metadata' => $this->metadata,
        ];
    }
}
