<?php

namespace App\Console\Commands;

use App\Models\Amenity;
use App\Models\Floor;
use App\Models\MapFeature;
use App\Models\Place;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class SeedMapFromStatic extends Command
{
    protected $signature = 'map:seed-from-static {--fresh : Wipe map tables before seeding}';

    protected $description = 'Seed places, floors, amenities, and features from public/data static Almaza files';

    public function handle(): int
    {
        $base = realpath(config('map.static_data_path'));
        if (! $base || ! is_dir($base)) {
            $this->error('Static data path not found: '.config('map.static_data_path'));

            return self::FAILURE;
        }

        if ($this->option('fresh')) {
            DB::table('dxf_imports')->delete();
            MapFeature::query()->delete();
            Amenity::query()->delete();
            Floor::query()->delete();
            Place::query()->delete();
            $this->warn('Cleared existing map data');
        }

        $places = $this->readJson($base.'/places.json');
        foreach ($places as $p) {
            Place::updateOrCreate(
                ['id' => $p['id']],
                [
                    'name' => $p['name'],
                    'address' => $p['address'] ?? null,
                    'lat' => $p['location']['lat'],
                    'lng' => $p['location']['lng'],
                    'metadata' => $p['metadata'] ?? null,
                ]
            );
        }
        $this->info('Places: '.count($places));

        $floors = $this->readJson($base.'/floors.json');
        foreach ($floors as $f) {
            Floor::updateOrCreate(
                ['id' => $f['id']],
                [
                    'place_id' => $f['place_id'],
                    'level' => $f['level'],
                    'name' => $f['name'],
                    'floorplan_image_url' => $f['floorplan_image_url'] ?? null,
                    'anchors' => $f['anchors'] ?? null,
                    'metadata' => $f['metadata'] ?? null,
                ]
            );
        }
        $this->info('Floors: '.count($floors));

        $amenities = $this->readJson($base.'/amenities.json');
        $iconDir = $base.'/amenities';
        foreach ($amenities as $a) {
            $id = $a['id'];
            $iconPath = null;
            $fileName = str_replace(':', '_', $id).'.png';
            $src = $iconDir.'/'.$fileName;
            if (is_file($src)) {
                $dest = 'amenities/'.$fileName;
                Storage::disk('public')->put($dest, file_get_contents($src));
                $iconPath = $dest;
            }

            Amenity::updateOrCreate(
                ['id' => $id],
                [
                    'title' => $a['title'],
                    'icon_path' => $iconPath,
                ]
            );
        }
        $this->info('Amenities: '.count($amenities));

        $fc = $this->readJson($base.'/features.geojson');
        $features = $fc['features'] ?? [];
        $bar = $this->output->createProgressBar(count($features));
        $bar->start();

        foreach ($features as $feature) {
            $props = $feature['properties'] ?? [];
            $id = $feature['id'] ?? ($props['id'] ?? null);
            if (! $id) {
                $id = (string) \Illuminate\Support\Str::uuid();
            }

            $known = [
                'id', 'type', 'class', 'level', 'floor_id', 'title', 'title_i18n',
                'amenity', 'usecase', 'visibility', 'metadata',
            ];
            $extra = array_diff_key($props, array_flip($known));

            MapFeature::updateOrCreate(
                ['id' => (string) $id],
                [
                    'type' => $props['type'] ?? null,
                    'class' => $props['class'] ?? null,
                    'level' => isset($props['level']) ? (float) $props['level'] : null,
                    'floor_id' => $props['floor_id'] ?? null,
                    'title' => $props['title'] ?? null,
                    'title_i18n' => $props['title_i18n'] ?? null,
                    'amenity_id' => $props['amenity'] ?? null,
                    'usecase' => $props['usecase'] ?? null,
                    'visibility' => $props['visibility'] ?? null,
                    'placement_status' => 'placed',
                    'geometry' => $feature['geometry'],
                    'metadata' => $props['metadata'] ?? null,
                    'properties_extra' => $extra ?: null,
                ]
            );
            $bar->advance();
        }
        $bar->finish();
        $this->newLine();
        $this->info('Features: '.count($features));

        return self::SUCCESS;
    }

    private function readJson(string $path): array
    {
        if (! is_file($path)) {
            throw new \RuntimeException("Missing file: {$path}");
        }

        $data = json_decode(file_get_contents($path), true);
        if (! is_array($data)) {
            throw new \RuntimeException("Invalid JSON: {$path}");
        }

        return $data;
    }
}
