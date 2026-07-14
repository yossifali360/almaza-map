<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // SQLite cannot easily alter FK columns — rebuild stores with nullable group_id.
        if (Schema::getConnection()->getDriverName() === 'sqlite') {
            Schema::disableForeignKeyConstraints();

            Schema::rename('stores', 'stores_old_group_nullable');

            Schema::create('stores', function (Blueprint $table) {
                $table->string('id')->primary();
                $table->string('group_id')->nullable();
                $table->string('subcategory_id')->nullable();
                $table->string('name');
                $table->json('title_i18n')->nullable();
                $table->string('logo_path')->nullable();
                $table->string('amenity_id')->nullable();
                $table->timestamps();

                $table->foreign('group_id')->references('id')->on('groups')->nullOnDelete();
                $table->foreign('subcategory_id')->references('id')->on('subcategories')->nullOnDelete();
                $table->foreign('amenity_id')->references('id')->on('amenities')->nullOnDelete();
            });

            $rows = DB::table('stores_old_group_nullable')->get();
            foreach ($rows as $row) {
                DB::table('stores')->insert([
                    'id' => $row->id,
                    'group_id' => $row->group_id,
                    'subcategory_id' => $row->subcategory_id ?? null,
                    'name' => $row->name,
                    'title_i18n' => $row->title_i18n,
                    'logo_path' => $row->logo_path,
                    'amenity_id' => $row->amenity_id,
                    'created_at' => $row->created_at,
                    'updated_at' => $row->updated_at,
                ]);
            }

            Schema::drop('stores_old_group_nullable');
            Schema::enableForeignKeyConstraints();

            return;
        }

        Schema::table('stores', function (Blueprint $table) {
            $table->dropForeign(['group_id']);
        });
        Schema::table('stores', function (Blueprint $table) {
            $table->string('group_id')->nullable()->change();
            $table->foreign('group_id')->references('id')->on('groups')->nullOnDelete();
        });
    }

    public function down(): void
    {
        // Non-destructive rollback omitted for SQLite rebuild.
    }
};

