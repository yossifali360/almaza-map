<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Group extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'name',
        'slug',
        'sort_order',
        'color',
        'is_elevator',
        'is_stairs',
        'is_escalator',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
            'is_elevator' => 'boolean',
            'is_stairs' => 'boolean',
            'is_escalator' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::creating(function (Group $group) {
            if (! $group->id) {
                $group->id = (string) Str::uuid();
            }
            if (! $group->slug) {
                $group->slug = Str::slug($group->name);
            }
        });
    }

    public function stores(): HasMany
    {
        return $this->hasMany(Store::class)->orderBy('name');
    }
}
