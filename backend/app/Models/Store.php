<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Store extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'group_id',
        'subcategory_id',
        'name',
        'title_i18n',
        'logo_path',
    ];

    protected function casts(): array
    {
        return [
            'title_i18n' => 'array',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Store $store) {
            if (! $store->id) {
                $store->id = (string) Str::uuid();
            }
        });
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(Group::class);
    }

    public function subcategory(): BelongsTo
    {
        return $this->belongsTo(Subcategory::class);
    }

    public function features(): HasMany
    {
        return $this->hasMany(MapFeature::class, 'store_id');
    }
}
