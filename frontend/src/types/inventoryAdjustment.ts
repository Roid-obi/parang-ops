import { RawIngredient } from "./ingredient";
import { PackedStock } from "./packedStock";
import { PreparedIngredient } from "./preparedIngredient";

export type AdjustmentCategory = "USAGE" | "WASTE";
export type InventoryItemType = "RAW" | "PACKED" | "PREPARED";

export interface InventoryAdjustment {
  id: string;
  category: AdjustmentCategory;
  itemType: InventoryItemType;
  rawIngredientId: string | null;
  packedStockId: string | null;
  preparedIngredientId: string | null;
  quantity: number;
  cost: number;
  reason: string | null;
  recordedBy: string;
  createdAt: string;
  updatedAt: string;

  // Joined relations
  rawIngredient?: RawIngredient;
  packedStock?: PackedStock;
  preparedIngredient?: PreparedIngredient;
}

export interface CreateAdjustmentParams {
  category: AdjustmentCategory;
  itemType: InventoryItemType;
  itemId: string;
  quantity: number;
  reason?: string;
  recordedBy: string;
}
