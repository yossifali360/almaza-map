<?php

namespace App\Services;

/**
 * Convert CAD local XY to WGS84 lng/lat.
 *
 * Modes:
 * - origin_scale: {origin_x, origin_y, origin_lng, origin_lat, meters_per_unit, rotation_deg}
 * - anchors: map CAD bbox corners to floor anchors (NW, NE, SW, SE) as lat/lng
 */
class Georeferencer
{
    /**
     * @param  array{0: float, 1: float}  $xy  CAD [x, y]
     * @return array{0: float, 1: float}  [lng, lat]
     */
    public function transform(array $xy, array $config): array
    {
        $mode = $config['mode'] ?? 'origin_scale';

        return $mode === 'anchors'
            ? $this->fromAnchors($xy, $config)
            : $this->fromOriginScale($xy, $config);
    }

    /**
     * @param  list<array{0: float, 1: float}>  $points
     * @return list<array{0: float, 1: float}>
     */
    public function transformRing(array $points, array $config): array
    {
        return array_map(fn ($p) => $this->transform($p, $config), $points);
    }

    /**
     * @param  array{0: float, 1: float}  $xy
     * @return array{0: float, 1: float}
     */
    private function fromOriginScale(array $xy, array $config): array
    {
        $ox = (float) ($config['origin_x'] ?? 0);
        $oy = (float) ($config['origin_y'] ?? 0);
        $olng = (float) ($config['origin_lng'] ?? 0);
        $olat = (float) ($config['origin_lat'] ?? 0);
        $scale = (float) ($config['meters_per_unit'] ?? 1);
        $rot = deg2rad((float) ($config['rotation_deg'] ?? 0));

        $dx = ($xy[0] - $ox) * $scale;
        $dy = ($xy[1] - $oy) * $scale;
        $east = $dx * cos($rot) - $dy * sin($rot);
        $north = $dx * sin($rot) + $dy * cos($rot);

        $latRad = deg2rad($olat);
        $metersPerDegLat = 111320.0;
        $metersPerDegLng = 111320.0 * cos($latRad);

        $lng = $olng + ($east / max($metersPerDegLng, 1e-9));
        $lat = $olat + ($north / $metersPerDegLat);

        return [$lng, $lat];
    }

    /**
     * Bilinear map from CAD bbox to geographic anchors.
     * anchors: [{lat,lng} x4] order NW, NE, SW, SE (same as floor anchors style).
     *
     * @param  array{0: float, 1: float}  $xy
     * @return array{0: float, 1: float}
     */
    private function fromAnchors(array $xy, array $config): array
    {
        $minX = (float) ($config['cad_min_x'] ?? 0);
        $maxX = (float) ($config['cad_max_x'] ?? 1);
        $minY = (float) ($config['cad_min_y'] ?? 0);
        $maxY = (float) ($config['cad_max_y'] ?? 1);
        $anchors = $config['anchors'] ?? [];

        if (count($anchors) < 4) {
            return $this->fromOriginScale($xy, $config);
        }

        $u = ($maxX === $minX) ? 0.0 : ($xy[0] - $minX) / ($maxX - $minX);
        $v = ($maxY === $minY) ? 0.0 : ($xy[1] - $minY) / ($maxY - $minY);

        // Floor anchors in Almaza data: [0]=NW-ish, [1]=NE, [2]=SW, [3]=SE
        $nw = $anchors[0];
        $ne = $anchors[1];
        $sw = $anchors[2];
        $se = $anchors[3];

        $latTop = $this->lerp((float) $nw['lat'], (float) $ne['lat'], $u);
        $lngTop = $this->lerp((float) $nw['lng'], (float) $ne['lng'], $u);
        $latBot = $this->lerp((float) $sw['lat'], (float) $se['lat'], $u);
        $lngBot = $this->lerp((float) $sw['lng'], (float) $se['lng'], $u);

        $lat = $this->lerp($latBot, $latTop, $v);
        $lng = $this->lerp($lngBot, $lngTop, $v);

        return [$lng, $lat];
    }

    private function lerp(float $a, float $b, float $t): float
    {
        return $a + ($b - $a) * $t;
    }

    /**
     * Compute CAD extents from entity points.
     *
     * @param  list<array{points: list<array{0: float, 1: float}>}>  $entities
     * @return array{min_x: float, max_x: float, min_y: float, max_y: float}
     */
    public function extents(array $entities): array
    {
        $minX = INF;
        $maxX = -INF;
        $minY = INF;
        $maxY = -INF;

        foreach ($entities as $entity) {
            foreach ($entity['points'] as [$x, $y]) {
                $minX = min($minX, $x);
                $maxX = max($maxX, $x);
                $minY = min($minY, $y);
                $maxY = max($maxY, $y);
            }
        }

        if (! is_finite($minX)) {
            return ['min_x' => 0, 'max_x' => 1, 'min_y' => 0, 'max_y' => 1];
        }

        return [
            'min_x' => $minX,
            'max_x' => $maxX,
            'min_y' => $minY,
            'max_y' => $maxY,
        ];
    }
}
