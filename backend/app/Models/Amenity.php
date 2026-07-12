<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Amenity extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'id',
        'title',
        'icon_path',
    ];

    public function toApiArray(): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
        ];
    }
}
