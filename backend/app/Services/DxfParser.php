<?php

namespace App\Services;

/**
 * Minimal DXF reader for LWPOLYLINE, POLYLINE, LINE, POINT entities.
 */
class DxfParser
{
    /**
     * @return array{layers: list<string>, entities: list<array>}
     */
    public function parse(string $contents): array
    {
        $pairs = $this->toPairs($contents);
        $entities = [];
        $layers = [];
        $i = 0;
        $n = count($pairs);

        while ($i < $n) {
            [$code, $value] = $pairs[$i];
            if ($code === '0' && in_array($value, ['LWPOLYLINE', 'POLYLINE', 'LINE', 'POINT'], true)) {
                $entity = $this->readEntity($pairs, $i, $value);
                if ($entity !== null) {
                    $entities[] = $entity;
                    $layers[$entity['layer']] = true;
                }
                continue;
            }
            $i++;
        }

        $layerNames = array_keys($layers);
        sort($layerNames);

        return [
            'layers' => $layerNames,
            'entities' => $entities,
            'entity_count' => count($entities),
        ];
    }

    /**
     * @return list<array{0: string, 1: string}>
     */
    private function toPairs(string $contents): array
    {
        $lines = preg_split("/\r\n|\n|\r/", $contents) ?: [];
        $pairs = [];
        $count = count($lines);

        for ($i = 0; $i + 1 < $count; $i += 2) {
            $code = trim($lines[$i]);
            $value = rtrim($lines[$i + 1], "\r");
            if ($code === '' && $value === '' && $i + 2 >= $count) {
                break;
            }
            $pairs[] = [$code, $value];
        }

        return $pairs;
    }

    /**
     * @param  list<array{0: string, 1: string}>  $pairs
     * @return array{type: string, layer: string, closed: bool, points: list<array{0: float, 1: float}>}|null
     */
    private function readEntity(array $pairs, int &$i, string $type): ?array
    {
        $layer = '0';
        $closed = false;
        $points = [];
        $x = null;
        $y = null;
        $x1 = null;
        $y1 = null;
        $x2 = null;
        $y2 = null;
        $vertices = [];
        $i++;

        if ($type === 'POLYLINE') {
            while ($i < count($pairs)) {
                [$code, $value] = $pairs[$i];
                if ($code === '0') {
                    if ($value === 'VERTEX') {
                        $vx = null;
                        $vy = null;
                        $i++;
                        while ($i < count($pairs)) {
                            [$c, $v] = $pairs[$i];
                            if ($c === '0') {
                                break;
                            }
                            if ($c === '8') {
                                $layer = $v;
                            }
                            if ($c === '10') {
                                $vx = (float) $v;
                            }
                            if ($c === '20') {
                                $vy = (float) $v;
                            }
                            $i++;
                        }
                        if ($vx !== null && $vy !== null) {
                            $vertices[] = [$vx, $vy];
                        }
                        continue;
                    }
                    if ($value === 'SEQEND') {
                        $i++;
                        break;
                    }
                    break;
                }
                if ($code === '8') {
                    $layer = $value;
                }
                if ($code === '70' && (((int) $value) & 1) === 1) {
                    $closed = true;
                }
                $i++;
            }
            $points = $vertices;
        } else {
            while ($i < count($pairs)) {
                [$code, $value] = $pairs[$i];
                if ($code === '0') {
                    break;
                }
                if ($code === '8') {
                    $layer = $value;
                }
                if ($type === 'LWPOLYLINE') {
                    if ($code === '70' && (((int) $value) & 1) === 1) {
                        $closed = true;
                    }
                    if ($code === '10') {
                        $x = (float) $value;
                    }
                    if ($code === '20' && $x !== null) {
                        $points[] = [$x, (float) $value];
                        $x = null;
                    }
                }
                if ($type === 'LINE') {
                    if ($code === '10') {
                        $x1 = (float) $value;
                    }
                    if ($code === '20') {
                        $y1 = (float) $value;
                    }
                    if ($code === '11') {
                        $x2 = (float) $value;
                    }
                    if ($code === '21') {
                        $y2 = (float) $value;
                    }
                }
                if ($type === 'POINT') {
                    if ($code === '10') {
                        $x = (float) $value;
                    }
                    if ($code === '20') {
                        $y = (float) $value;
                    }
                }
                $i++;
            }

            if ($type === 'LINE' && $x1 !== null && $y1 !== null && $x2 !== null && $y2 !== null) {
                $points = [[$x1, $y1], [$x2, $y2]];
            }
            if ($type === 'POINT' && $x !== null && $y !== null) {
                $points = [[$x, $y]];
            }
        }

        if ($points === []) {
            return null;
        }

        if ($type === 'LWPOLYLINE' || $type === 'POLYLINE') {
            if ($closed && count($points) > 2) {
                $first = $points[0];
                $last = $points[count($points) - 1];
                if ($first[0] !== $last[0] || $first[1] !== $last[1]) {
                    $points[] = $first;
                }
            }
        }

        return [
            'type' => $type,
            'layer' => $layer,
            'closed' => $closed || ($type === 'LWPOLYLINE' && count($points) > 3 && $points[0] === $points[count($points) - 1]),
            'points' => $points,
        ];
    }
}
