<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('groups', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('slug')->unique();
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('stores', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('group_id')->constrained('groups')->cascadeOnDelete();
            $table->string('name');
            $table->json('title_i18n')->nullable();
            $table->string('logo_path')->nullable();
            $table->string('amenity_id')->nullable()->index();
            $table->timestamps();
        });

        Schema::create('map_features_new', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('type')->nullable()->index();
            $table->string('class')->nullable();
            $table->double('level')->nullable()->index();
            $table->uuid('floor_id')->nullable();
            $table->uuid('store_id')->nullable();
            $table->string('title')->nullable();
            $table->json('title_i18n')->nullable();
            $table->string('amenity_id')->nullable()->index();
            $table->string('usecase')->nullable();
            $table->string('visibility')->nullable();
            $table->string('placement_status')->default('unplaced')->index();
            $table->double('x')->nullable();
            $table->double('y')->nullable();
            $table->json('geometry')->nullable();
            $table->json('cad_geometry')->nullable();
            $table->json('metadata')->nullable();
            $table->json('properties_extra')->nullable();
            $table->timestamps();
        });

        $rows = DB::table('map_features')->get();
        foreach ($rows as $row) {
            DB::table('map_features_new')->insert([
                'id' => $row->id,
                'type' => $row->type,
                'class' => $row->class,
                'level' => $row->level,
                'floor_id' => $row->floor_id,
                'store_id' => null,
                'title' => $row->title,
                'title_i18n' => $row->title_i18n,
                'amenity_id' => $row->amenity_id,
                'usecase' => $row->usecase,
                'visibility' => $row->visibility,
                'placement_status' => $row->geometry ? 'placed' : 'unplaced',
                'x' => null,
                'y' => null,
                'geometry' => $row->geometry,
                'cad_geometry' => null,
                'metadata' => $row->metadata,
                'properties_extra' => $row->properties_extra,
                'created_at' => $row->created_at,
                'updated_at' => $row->updated_at,
            ]);
        }

        Schema::drop('map_features');
        Schema::rename('map_features_new', 'map_features');

        Schema::table('map_features', function (Blueprint $table) {
            $table->foreign('floor_id')->references('id')->on('floors')->nullOnDelete();
            $table->foreign('store_id')->references('id')->on('stores')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('map_features', function (Blueprint $table) {
            $table->dropForeign(['store_id']);
        });

        Schema::create('map_features_old', function (Blueprint $table) {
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

        foreach (DB::table('map_features')->get() as $row) {
            if ($row->geometry === null) {
                continue;
            }
            DB::table('map_features_old')->insert([
                'id' => $row->id,
                'type' => $row->type,
                'class' => $row->class,
                'level' => $row->level,
                'floor_id' => $row->floor_id,
                'title' => $row->title,
                'title_i18n' => $row->title_i18n,
                'amenity_id' => $row->amenity_id,
                'usecase' => $row->usecase,
                'visibility' => $row->visibility,
                'geometry' => $row->geometry,
                'metadata' => $row->metadata,
                'properties_extra' => $row->properties_extra,
                'created_at' => $row->created_at,
                'updated_at' => $row->updated_at,
            ]);
        }

        Schema::drop('map_features');
        Schema::rename('map_features_old', 'map_features');
        Schema::dropIfExists('stores');
        Schema::dropIfExists('groups');
    }
};
