<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Place extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'name',
        'address',
        'lat',
        'lng',
        'metadata',
    ];

    protected function casts(): array
    {
        return [
            'metadata' => 'array',
            'lat' => 'float',
            'lng' => 'float',
        ];
    }

    public function floors(): HasMany
    {
        return $this->hasMany(Floor::class);
    }

    public function toApiArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'address' => $this->address,
            'location' => [
                'lat' => $this->lat,
                'lng' => $this->lng,
            ],
            'metadata' => $this->metadata,
        ];
    }
}
