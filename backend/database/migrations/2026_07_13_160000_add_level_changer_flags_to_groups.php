<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('groups', function (Blueprint $table) {
            $table->boolean('is_elevator')->default(false)->after('color');
            $table->boolean('is_stairs')->default(false)->after('is_elevator');
            $table->boolean('is_escalator')->default(false)->after('is_stairs');
        });
    }

    public function down(): void
    {
        Schema::table('groups', function (Blueprint $table) {
            $table->dropColumn(['is_elevator', 'is_stairs', 'is_escalator']);
        });
    }
};
