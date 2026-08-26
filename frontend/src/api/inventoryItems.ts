import { InventoryItemDropdownOption, InventoryItemSummary } from "../types/purchase";

export async function fetchInventoryItemDropdown(
  search = ""
): Promise<InventoryItemDropdownOption[]> {
  const params = new URLSearchParams({ search });
  const res = await fetch(`/api/inventory-items/dropdown?${params.toString()}`);
  if (!res.ok) throw new Error("Failed to fetch items");
  return res.json();
}

export async function fetchInventoryItems(
  search = "",
  page = 1,
  limit = 6
): Promise<{ items: InventoryItemSummary[]; pagination: { total: number; totalPages: number } }> {
  const params = new URLSearchParams({ search, page: String(page), limit: String(limit) });
  const res = await fetch(`/api/inventory-items?${params.toString()}`);
  if (!res.ok) throw new Error("Failed to fetch inventory items");
  return res.json();
}
