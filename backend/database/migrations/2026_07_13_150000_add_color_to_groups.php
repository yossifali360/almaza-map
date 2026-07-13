<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('groups', function (Blueprint $table) {
            $table->string('color', 7)->default('#00C1D5')->after('sort_order');
        });

        $palette = ['#00C1D5', '#FF8A3D', '#A78BFA', '#34D399', '#F472B6', '#FBBF24', '#60A5FA', '#F87171'];
        $i = 0;
        foreach (DB::table('groups')->orderBy('sort_order')->orderBy('name')->get() as $group) {
            DB::table('groups')->where('id', $group->id)->update([
                'color' => $palette[$i % count($palette)],
            ]);
            $i++;
        }
    }

    public function down(): void
    {
        Schema::table('groups', function (Blueprint $table) {
            $table->dropColumn('color');
        });
    }
};
