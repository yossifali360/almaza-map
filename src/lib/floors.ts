import type { Floor } from "./types";

/** Display order for Almaza floor switcher (top → bottom). */
export function visibleFloors(floors: Floor[]): Floor[] {
  // Prefer mall shopping floors first like the live UI (2nd, 1st), then parking/basement
  const preferred = [1, 0, 1.5, 0.5, -1];
  return [...floors].sort((a, b) => {
    const ia = preferred.indexOf(a.level);
    const ib = preferred.indexOf(b.level);
    if (ia === -1 && ib === -1) return b.level - a.level;
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
}

export function floorLabel(floor: Floor): string {
  return floor.name;
}

export function rasterLevelParam(level: number): string {
  return String(level);
}

export function findFloorByLevel(floors: Floor[], level: number): Floor | undefined {
  return floors.find((f) => f.level === level);
}
