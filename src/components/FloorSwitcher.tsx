import type { Floor } from "../lib/types";
import { floorLabel, visibleFloors } from "../lib/floors";

type Props = {
  floors: Floor[];
  level: number;
  onChange: (level: number) => void;
};

export function FloorSwitcher({ floors, level, onChange }: Props) {
  const list = visibleFloors(floors);
  return (
    <div className="floor-switcher" role="listbox" aria-label="Floors">
      {list.map((f) => (
        <button
          key={f.id}
          type="button"
          role="option"
          aria-selected={f.level === level}
          className={f.level === level ? "floor-btn active" : "floor-btn"}
          onClick={() => onChange(f.level)}
        >
          {floorLabel(f)}
        </button>
      ))}
    </div>
  );
}
