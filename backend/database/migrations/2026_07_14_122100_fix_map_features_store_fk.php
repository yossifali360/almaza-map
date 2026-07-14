<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Fix broken store_id FK left pointing at stores_old_group_nullable
 * after an earlier SQLite table rebuild.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::getConnection()->getDriverName() !== 'sqlite') {
            Schema::table('map_features', function (Blueprint $table) {
                $table->dropForeign(['store_id']);
                $table->foreign('store_id')->references('id')->on('stores')->nullOnDelete();
            });

            return;
        }

        Schema::disableForeignKeyConstraints();

        Schema::rename('map_features', 'map_features_old_fk');

        Schema::create('map_features', function (Blueprint $table) {
            $table->string('id')->primary();
            $table->string('type')->nullable()->index();
            $table->string('class')->nullable();
            $table->double('level')->nullable()->index();
            $table->uuid('floor_id')->nullable();
            $table->string('store_id')->nullable();
            $table->string('title')->nullable();
            $table->json('title_i18n')->nullable();
            $table->string('amenity_id')->nullable()->index();
            $table->string('usecase')->nullable();
            $table->string('visibility')->nullable();
            $table->string('placement_status')->default('unplaced');
            $table->double('x')->nullable();
            $table->double('y')->nullable();
            $table->json('geometry')->nullable();
            $table->json('cad_geometry')->nullable();
            $table->json('metadata')->nullable();
            $table->json('properties_extra')->nullable();
            $table->timestamps();

            $table->foreign('floor_id')->references('id')->on('floors')->nullOnDelete();
            $table->foreign('store_id')->references('id')->on('stores')->nullOnDelete();
        });

        $rows = DB::table('map_features_old_fk')->get();
        foreach ($rows as $row) {
            $arr = (array) $row;
            // Drop unknown columns if any
            $payload = array_intersect_key($arr, array_flip([
                'id', 'type', 'class', 'level', 'floor_id', 'store_id', 'title', 'title_i18n',
                'amenity_id', 'usecase', 'visibility', 'placement_status', 'x', 'y',
                'geometry', 'cad_geometry', 'metadata', 'properties_extra',
                'created_at', 'updated_at',
            ]));
            DB::table('map_features')->insert($payload);
        }

        Schema::drop('map_features_old_fk');
        Schema::enableForeignKeyConstraints();
    }

    public function down(): void
    {
        //
    }
};
