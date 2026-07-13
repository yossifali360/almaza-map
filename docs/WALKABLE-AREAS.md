# Walkable Areas & Indoor Routing

How the map decides where a visitor can walk, and what the user sees.

## Summary

Visitors walk **inside closed walkable polygons** (floor patches). Optional **corridor centerlines** (`path-network`) still work and soft-prefer routes when both exist. Elevators / escalators / stairs connect floors.

## Data

| Property | Role |
|----------|------|
| `type: "walkable"` | Closed polygon — visitors may walk inside |
| `class: "walkable"` | Placement tag |
| `usecase: "routing"` | Placement tag |
| `class: "path"` / `type: "path-network"` | Optional corridor LineString |
| `level` | Floor for that geometry |

Shop / dining / facilities polygons are **obstacles** carved out of the walkable grid. Destinations snap to the nearest walkable cell or path node.

Level changers: feature `type` becomes `elevator`, `escalator`, or `stairs` when the linked **Group** has the matching flag.

## How routing builds the graph

Implemented in [`src/lib/routing.ts`](../src/lib/routing.ts):

1. Build a free-space grid (~2.8 m cells) inside each floor’s `walkable` polygons, skipping cells inside shop units.
2. Densify optional `path-network` lines and link/bridge nearby path nodes.
3. Attach elevators / escalators / stairs, then connect shafts across levels.
4. Dijkstra between From/To attach points.
5. Draw the route polyline (`route` GeoJSON source).

If no path exists, the UI shows a hint to draw walkable floor or corridor lines in Map Studio.

## What the user sees

| Moment | Feedback |
|--------|----------|
| Browsing the map | Soft cyan fill (`mall-walkable`); optional dashed corridor preview when `VITE_MAP_SHOW_CORRIDORS` is on |
| After **Show route** | Cyan route line between From and To |
| **Play walkthrough** | Animated marker follows that line floor by floor |
| No route | Error hint above; From/To stay selected |

## Authoring (Map Studio)

### Curve (walkable floor)

1. Select the floor.
2. Choose **Curve**.
3. Click anchors around the corridor / plaza; **Alt+drag** for Bézier handles.
4. Click the **cyan first point** (or press **Enter** with ≥3 points) to close.
5. Auto-saves as `type=walkable`. Stay on the tool to draw the next patch.

### Walk corridor / Walk curve (optional centerlines)

1. **Walk corridor** — straight centerline.
2. **Walk curve** — curved centerline (Alt+drag handles; **Enter** to finish).
3. Both auto-save as `type=path-network`, `class=path`.

### Import

- DXF / GeoJSON path layers map to `path-network` with `class=path`.
- Walkable polygons can be imported as `type=walkable` GeoJSON polygons.

Example walkable polygon:

```json
{
  "type": "Feature",
  "properties": {
    "type": "walkable",
    "class": "walkable",
    "level": 0,
    "title": "Main atrium"
  },
  "geometry": {
    "type": "Polygon",
    "coordinates": [
      [
        [31.36500, 30.08150],
        [31.36540, 30.08150],
        [31.36540, 30.08180],
        [31.36500, 30.08180],
        [31.36500, 30.08150]
      ]
    ]
  }
}
```

## Related

- Visitor style: [`src/lib/almazaStyle.ts`](../src/lib/almazaStyle.ts)
- Env flags: [`src/lib/mapEnv.ts`](../src/lib/mapEnv.ts)
- Studio: [`admin/src/modules/studio/MapStudioPage.tsx`](../admin/src/modules/studio/MapStudioPage.tsx)
