<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

class Facility extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'name',
        'slug',
        'icon_path',
        'sort_order',
        'description',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Facility $facility) {
            if (! $facility->id) {
                $facility->id = (string) Str::uuid();
            }
            if (! $facility->slug) {
                $facility->slug = Str::slug($facility->name);
            }
        });
    }
}
