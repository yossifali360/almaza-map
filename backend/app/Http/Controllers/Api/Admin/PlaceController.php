<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\Admin\PlaceResource;
use App\Models\Place;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PlaceController extends Controller
{
    public function options(): AnonymousResourceCollection
    {
        return PlaceResource::collection(Place::query()->orderBy('name')->get());
    }
}
