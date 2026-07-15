# Walk corridors (path-network)

Directions use **corridor centerlines** only (`type: path-network`, `class: path`). There is no separate walkable-floor polygon mesh.

## Author in Map Studio

| Tool | Saves as |
|------|----------|
| **Walk corridor** (line) | `path-network` LineString |

Also place **gates** on shop edges so routes can enter units.

## How routing works

1. Build a graph from path-network lines on each floor.
2. Connect floors via elevator / escalator / stairs with matching `pair_code`.
3. Snap gates → nearest corridor node → Dijkstra to destination gate.

## Visitor map

Optional dashed corridor preview when `VITE_MAP_SHOW_CORRIDORS` is on (`mall-path-network`).

## Tips

- Draw continuous corridors that pass near shop gates.
- Link upstairs/downstairs changers with the same pair code.
- Draw **dead-zone** polygons where shortcuts must not cut through solid space (routing treats them as obstacles).
- If route fails: “no corridors” or “gate too far from corridor” — add or extend Walk corridor.

Details: [FEATURE-PLACEMENT-PLAN.md](./FEATURE-PLACEMENT-PLAN.md) · visitor `src/lib/routing.ts`.
