<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('dxf_imports', function (Blueprint $table) {
            $table->id();
            $table->string('filename');
            $table->string('stored_path');
            $table->foreignUuid('floor_id')->nullable()->constrained('floors')->nullOnDelete();
            $table->double('level')->nullable();
            $table->json('layer_mapping')->nullable();
            $table->json('georeference')->nullable();
            $table->json('preview')->nullable();
            $table->string('status')->default('uploaded');
            $table->unsignedInteger('features_created')->default(0);
            $table->text('error_message')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('dxf_imports');
    }
};
