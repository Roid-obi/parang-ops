import { RepackedItemStatus } from "../../types/repackedItem";

/** Same visual language as Category List's status pill and the
 * Suppliers module's own badge (green for Active, gray for Inactive) —
 * kept as its own component here to match the per-feature folder
 * structure the rest of this app already uses. */
export default function RepackedItemStatusBadge({ status }: { status: RepackedItemStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full uppercase ${
        status === "ACTIVE"
          ? "bg-status-instockBg text-status-instock"
          : "bg-gray-100 text-parang-subtle"
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === "ACTIVE" ? "bg-status-instock" : "bg-parang-subtle"
        }`}
      />
      {status === "ACTIVE" ? "Active" : "Inactive"}
    </span>
  );
}
