import { NavLink } from "react-router-dom";

export default function InventoryTabs() {
  return (
    <div className="flex items-center gap-6 border-b border-parang-divider mb-6">
      <TabLink to="/inventory/stock-list" label="Stock List" />
      <TabLink to="/inventory/stock-purchase" label="Stock Purchase" />
      <TabLink to="/inventory/repacked-stock" label="Repacked Stock" />
    </div>
  );
}

function TabLink({ to, label }: { to: string; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `pb-3 text-sm font-medium border-b-2 ${
          isActive
            ? "text-parang-text font-semibold border-parang-text"
            : "text-parang-subtle border-transparent hover:text-parang-text"
        }`
      }
    >
      {label}
    </NavLink>
  );
}
