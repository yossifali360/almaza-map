<?php

namespace App\Services;

/**
 * Minimal DXF reader for LWPOLYLINE, POLYLINE, LINE, POINT entities.
 * Streams group-code pairs so large CAD exports do not exhaust memory.
 */
class DxfParser
{
    /** @var resource|null */
    private $stream = null;

    /** @var array{0: string, 1: string}|null */
    private ?array $pushback = null;

    /**
     * @return array{layers: list<string>, entities: list<array>, entity_count: int}
     */
    public function parse(string $contents): array
    {
        $stream = fopen('php://temp', 'r+');
        if ($stream === false) {
            throw new \RuntimeException('Unable to open temp stream for DXF parse');
        }

        fwrite($stream, $contents);
        rewind($stream);

        try {
            return $this->parseStream($stream);
        } finally {
            fclose($stream);
            $this->stream = null;
            $this->pushback = null;
        }
    }

    /**
     * @return array{layers: list<string>, entities: list<array>, entity_count: int}
     */
    public function parseFile(string $absolutePath): array
    {
        $stream = fopen($absolutePath, 'rb');
        if ($stream === false) {
            throw new \RuntimeException("Unable to open DXF: {$absolutePath}");
        }

        try {
            return $this->parseStream($stream);
        } finally {
            fclose($stream);
            $this->stream = null;
            $this->pushback = null;
        }
    }

    /**
     * @param  resource  $stream
     * @return array{layers: list<string>, entities: list<array>, entity_count: int}
     */
    private function parseStream($stream): array
    {
        $this->stream = $stream;
        $this->pushback = null;

        $entities = [];
        $layers = [];

        while (($pair = $this->nextPair()) !== null) {
            [$code, $value] = $pair;
            if ($code !== '0' || ! in_array($value, ['LWPOLYLINE', 'POLYLINE', 'LINE', 'POINT'], true)) {
                continue;
            }

            $entity = $this->readEntity($value);
            if ($entity !== null) {
                $entities[] = $entity;
                $layers[$entity['layer']] = true;
            }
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
     * @return array{0: string, 1: string}|null
     */
    private function nextPair(): ?array
    {
        if ($this->pushback !== null) {
            $pair = $this->pushback;
            $this->pushback = null;

            return $pair;
        }

        $codeLine = fgets($this->stream);
        if ($codeLine === false) {
            return null;
        }

        $valueLine = fgets($this->stream);
        if ($valueLine === false) {
            return null;
        }

        $code = trim($codeLine);
        $value = rtrim($valueLine, "\r\n");

        if ($code === '' && $value === '' && feof($this->stream)) {
            return null;
        }

        // Layer names and text often use CAD code pages (e.g. Windows-1256).
        if ($code === '8' || $code === '1' || $code === '2' || $code === '3') {
            $value = $this->toUtf8($value);
        }

        return [$code, $value];
    }

    private function toUtf8(string $value): string
    {
        if ($value === '' || mb_check_encoding($value, 'UTF-8')) {
            return $value;
        }

        foreach (['ISO-8859-6', 'Windows-1252', 'ISO-8859-1'] as $from) {
            try {
                $converted = mb_convert_encoding($value, 'UTF-8', $from);
            } catch (\ValueError) {
                continue;
            }
            if (is_string($converted) && $converted !== '' && mb_check_encoding($converted, 'UTF-8')) {
                return $converted;
            }
        }

        $iconv = @iconv('CP1256', 'UTF-8//IGNORE', $value);
        if (is_string($iconv) && $iconv !== '') {
            return $iconv;
        }

        return mb_scrub($value, 'UTF-8');
    }

    /**
     * @param  array{0: string, 1: string}  $pair
     */
    private function unreadPair(array $pair): void
    {
        $this->pushback = $pair;
    }

    /**
     * @return array{type: string, layer: string, closed: bool, points: list<array{0: float, 1: float}>}|null
     */
    private function readEntity(string $type): ?array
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

        if ($type === 'POLYLINE') {
            $points = $this->readPolylineVertices($layer, $closed);
        } else {
            while (($pair = $this->nextPair()) !== null) {
                [$code, $value] = $pair;
                if ($code === '0') {
                    $this->unreadPair($pair);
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

        if (($type === 'LWPOLYLINE' || $type === 'POLYLINE') && $closed && count($points) > 2) {
            $first = $points[0];
            $last = $points[count($points) - 1];
            if ($first[0] !== $last[0] || $first[1] !== $last[1]) {
                $points[] = $first;
            }
        }

        return [
            'type' => $type,
            'layer' => $layer,
            'closed' => $closed || ($type === 'LWPOLYLINE' && count($points) > 3 && $points[0] === $points[count($points) - 1]),
            'points' => $points,
        ];
    }

    /**
     * @return list<array{0: float, 1: float}>
     */
    private function readPolylineVertices(string &$layer, bool &$closed): array
    {
        $vertices = [];

        while (($pair = $this->nextPair()) !== null) {
            [$code, $value] = $pair;

            if ($code === '0') {
                if ($value === 'VERTEX') {
                    $vx = null;
                    $vy = null;
                    while (($pair = $this->nextPair()) !== null) {
                        [$c, $v] = $pair;
                        if ($c === '0') {
                            $this->unreadPair($pair);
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
                    }
                    if ($vx !== null && $vy !== null) {
                        $vertices[] = [$vx, $vy];
                    }
                    continue;
                }

                if ($value === 'SEQEND') {
                    break;
                }

                $this->unreadPair($pair);
                break;
            }

            if ($code === '8') {
                $layer = $value;
            }
            if ($code === '70' && (((int) $value) & 1) === 1) {
                $closed = true;
            }
        }

        return $vertices;
    }
}
