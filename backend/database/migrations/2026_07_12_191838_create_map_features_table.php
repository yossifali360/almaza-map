<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('map_features', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('type')->nullable()->index();
            $table->string('class')->nullable();
            $table->double('level')->nullable()->index();
            $table->foreignUuid('floor_id')->nullable()->constrained('floors')->nullOnDelete();
            $table->string('title')->nullable();
            $table->json('title_i18n')->nullable();
            $table->string('amenity_id')->nullable()->index();
            $table->string('usecase')->nullable();
            $table->string('visibility')->nullable();
            $table->json('geometry');
            $table->json('metadata')->nullable();
            $table->json('properties_extra')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('map_features');
    }
};
