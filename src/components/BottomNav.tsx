type Tab = "categories" | "findcar" | "more";

type Props = {
  active: Tab | null;
  onSelect: (tab: Tab) => void;
};

export function BottomNav({ active, onSelect }: Props) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      <button
        type="button"
        className={active === "categories" ? "nav-item active" : "nav-item"}
        onClick={() => onSelect("categories")}
      >
        <span className="nav-icon grid-icon" />
        <span>Categories</span>
      </button>
      <button
        type="button"
        className={active === "findcar" ? "nav-item active" : "nav-item"}
        onClick={() => onSelect("findcar")}
      >
        <span className="nav-icon parking-icon">P</span>
        <span>Find my car</span>
      </button>
      <button
        type="button"
        className={active === "more" ? "nav-item active" : "nav-item"}
        onClick={() => onSelect("more")}
      >
        <span className="nav-icon more-icon" />
        <span>More</span>
      </button>
    </nav>
  );
}
