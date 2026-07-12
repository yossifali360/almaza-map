<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DxfImport extends Model
{
    protected $fillable = [
        'filename',
        'stored_path',
        'floor_id',
        'level',
        'layer_mapping',
        'georeference',
        'preview',
        'status',
        'features_created',
        'error_message',
    ];

    protected function casts(): array
    {
        return [
            'level' => 'float',
            'layer_mapping' => 'array',
            'georeference' => 'array',
            'preview' => 'array',
            'features_created' => 'integer',
        ];
    }

    public function floor(): BelongsTo
    {
        return $this->belongsTo(Floor::class);
    }
}
