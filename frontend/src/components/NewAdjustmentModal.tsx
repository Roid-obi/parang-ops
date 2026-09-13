import { useState, useEffect } from "react";
import { X, Save } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { AdjustmentCategory, InventoryItemType, CreateAdjustmentParams } from "../types/inventoryAdjustment";
import { createAdjustment } from "../api/inventoryAdjustments";
import { fetchAllIngredients } from "../api/ingredients";
import { fetchAllPackedStocks } from "../api/packedStock";
import { fetchLoggedPrepStock } from "../api/preparedIngredients";

interface Props {
  category: AdjustmentCategory;
  onClose: () => void;
  onSaved: () => void;
}

export default function NewAdjustmentModal({ category, onClose, onSaved }: Props) {
  const { staff } = useAuth();
  const [saving, setSaving] = useState(false);
  
  const [itemType, setItemType] = useState<InventoryItemType>("RAW");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");

  const [rawItems, setRawItems] = useState<any[]>([]);
  const [packedItems, setPackedItems] = useState<any[]>([]);
  const [prepItems, setPrepItems] = useState<any[]>([]);

  useEffect(() => {
    fetchAllIngredients().then(setRawItems).catch(() => {});
    fetchAllPackedStocks().then(setPackedItems).catch(() => {});
    fetchLoggedPrepStock().then(setPrepItems).catch(() => {});
  }, []);

  const activePool = itemType === "RAW" ? rawItems 
    : itemType === "PACKED" ? packedItems 
    : prepItems;

  const selectedItem = activePool.find(i => i.id === itemId);

  const unitLabel = itemType === "RAW" ? selectedItem?.satuan
    : itemType === "PACKED" ? selectedItem?.weightUnit
    : itemType === "PREPARED" ? selectedItem?.satuan
    : "";

  // PACKED stores `stok` as a pack count, but this form takes the
  // quantity in the pack's own weight unit (see unitLabel above) — so
  // the comparable "available" figure has to be converted the same
  // way the backend converts it back (quantity / weightPerPack).
  const availableQuantity = !selectedItem ? undefined
    : itemType === "PACKED" ? selectedItem.stok * selectedItem.weightPerPack
    : selectedItem.stok;

  const title = category === "USAGE" ? "Record Usage" : "Record Waste";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemId) return window.alert("Please select an item");
    if (Number(quantity) <= 0) return window.alert("Quantity must be greater than 0");
    if (availableQuantity !== undefined && Number(quantity) > availableQuantity) {
      return window.alert(`Quantity exceeds available stock (${availableQuantity} ${unitLabel})`);
    }

    setSaving(true);
    try {
      const payload: CreateAdjustmentParams = {
        category,
        itemType,
        itemId,
        quantity: Number(quantity),
        reason: reason.trim(),
        recordedBy: staff?.fullName || "Unknown Staff",
      };
      await createAdjustment(payload);
      onSaved();
      onClose();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to record adjustment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-parang-text/20 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg bg-white rounded-xl shadow-2xl overflow-hidden animate-slide-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-parang-outline bg-gray-50">
          <h2 className="text-lg font-bold text-parang-text">{title}</h2>
          <button type="button" onClick={onClose} className="p-1 text-parang-subtle hover:text-parang-text rounded-md hover:bg-gray-200 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">Item Type</span>
              <select 
                value={itemType} 
                onChange={(e) => {
                  setItemType(e.target.value as InventoryItemType);
                  setItemId("");
                }} 
                className="input"
              >
                <option value="RAW">Raw Ingredient</option>
                <option value="PACKED">Packed Stock</option>
                <option value="PREPARED">Prepared Ingredient</option>
              </select>
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">Select Item</span>
              <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="input" required>
                <option value="">-- Choose Item --</option>
                {activePool.map(i => (
                  <option key={i.id} value={i.id}>
                    {itemType === "RAW" ? i.namaBahan : itemType === "PACKED" ? i.packName : i.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">Quantity</span>
            <div className="relative">
              <input
                type="number"
                step="any"
                min="0.01"
                max={availableQuantity}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="input pr-16"
                placeholder="e.g. 50"
              />
              <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                <span className="text-sm font-medium text-parang-subtle bg-gray-50 px-2 py-0.5 rounded border border-parang-outline">
                  {unitLabel || "?"}
                </span>
              </div>
            </div>
            {selectedItem && (
              <p className="mt-1 text-xs text-parang-subtle">
                Available: {availableQuantity} {unitLabel}
              </p>
            )}
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">Reason / Note</span>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="input"
              placeholder={category === "WASTE" ? "e.g. Spilled, Expired" : "e.g. Testing, Daily ops"}
            />
          </label>

          <div className="flex justify-end gap-3 pt-4 border-t border-parang-outline">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-parang-neutral hover:text-parang-text hover:bg-gray-100 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving || !itemId} className="flex items-center gap-2 px-6 py-2 bg-accent-primary hover:bg-accent-primaryDeep text-white text-sm font-medium rounded-md shadow-sm disabled:opacity-50 transition-colors">
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
