import { useState, useEffect } from "react";
import { X, Save } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { AdjustmentCategory, InventoryItemType, CreateAdjustmentParams } from "../types/inventoryAdjustment";
import { WASTE_REASON_OPTIONS, WasteReason } from "../types/waste";
import { createAdjustment } from "../api/inventoryAdjustments";
import { fetchAllMenus } from "../api/menus";
import { createTransaction } from "../api/transactions";
import { fetchAllIngredients } from "../api/ingredients";
import { fetchAllPackedStocks } from "../api/packedStock";
import { fetchLoggedPrepStock } from "../api/preparedIngredients";
import { getAlternativeUnits, convertUnit } from "../utils/unitConversion";

/** A finished product isn't stock itself: wasting one takes its recipe's
 * ingredients out, the same way a sale does. */
type WastableType = InventoryItemType | "PRODUCT";

interface Props {
  category: AdjustmentCategory;
  onClose: () => void;
  onSaved: () => void;
}

/** How much of `item` is left on hand, in the unit that item is
 * actually tracked in — PACKED stores `stok` as a pack count, so its
 * comparable "available" figure has to be converted the same way the
 * backend converts it back (packs × weightPerPack). Used both for the
 * dropdown's own "X available" hint and for the selected item's stock
 * check. */
function getItemAvailability(itemType: WastableType, item: any): { quantity: number | undefined; unit: string } {
  if (itemType === "PRODUCT") return { quantity: undefined, unit: "porsi" };
  if (itemType === "PACKED") {
    return { quantity: item.stok * item.weightPerPack, unit: item.weightUnit };
  }
  return { quantity: item.stok, unit: item.satuan };
}

function formatQty(n: number) {
  return Number(n.toFixed(2));
}

export default function NewAdjustmentModal({ category, onClose, onSaved }: Props) {
  const { staff } = useAuth();
  const [saving, setSaving] = useState(false);
  
  const [itemType, setItemType] = useState<WastableType>("RAW");
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [inputUnit, setInputUnit] = useState("");
  const [wasteReason, setWasteReason] = useState<WasteReason | "">("");
  const [reason, setReason] = useState("");
  const isWaste = category === "WASTE";
  const noteRequired = isWaste && wasteReason === "OTHER";

  const [rawItems, setRawItems] = useState<any[]>([]);
  const [packedItems, setPackedItems] = useState<any[]>([]);
  const [prepItems, setPrepItems] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  useEffect(() => {
    fetchAllIngredients().then(setRawItems).catch(() => {});
    fetchAllPackedStocks().then(setPackedItems).catch(() => {});
    fetchLoggedPrepStock().then(setPrepItems).catch(() => {});
    if (isWaste) fetchAllMenus().then(setProducts).catch(() => {});
  }, [isWaste]);

  const activePool = itemType === "RAW" ? rawItems
    : itemType === "PACKED" ? packedItems
    : itemType === "PRODUCT" ? products
    : prepItems;

  const selectedItem = activePool.find(i => i.id === itemId);
  const { quantity: availableQuantity, unit: unitLabel } = selectedItem
    ? getItemAvailability(itemType, selectedItem)
    : { quantity: undefined, unit: "" };

  // Every unit this item's quantity can be typed in — its own unit
  // first, then any simple metric equivalent (kg<->gram, L<->mL) — so
  // e.g. a 5000 gram item can be logged as "5 kg" without the user
  // doing the math themselves.
  const alternativeUnits = unitLabel ? [unitLabel, ...getAlternativeUnits(unitLabel)] : [];

  // Reset to the new item's own unit whenever the selected item
  // changes, rather than leaving a stale unit (or quantity) from
  // whatever was previously selected.
  useEffect(() => {
    setInputUnit(unitLabel);
    setQuantity("");
  }, [itemId, itemType]);

  // What actually gets validated/submitted — the item's own unit is
  // what stock and cost are tracked in server-side, so a quantity typed
  // in an alternate unit (see alternativeUnits above) is converted back
  // before anything else touches it.
  const quantityInNativeUnit = (() => {
    const raw = Number(quantity) || 0;
    if (!inputUnit || inputUnit === unitLabel) return raw;
    return convertUnit(raw, inputUnit, unitLabel) ?? raw;
  })();

  const title = category === "USAGE" ? "Record Usage" : "Record Waste";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemId) return window.alert("Please select an item");
    if (quantityInNativeUnit <= 0) return window.alert("Quantity must be greater than 0");
    if (availableQuantity !== undefined && quantityInNativeUnit > availableQuantity) {
      return window.alert(`Quantity exceeds available stock (${availableQuantity} ${unitLabel})`);
    }

    if (isWaste && !wasteReason) return window.alert("Pilih alasan waste.");
    if (noteRequired && !reason.trim()) {
      return window.alert("Alasan Lainnya wajib disertai catatan.");
    }

    if (itemType === "PRODUCT" && !Number.isInteger(quantityInNativeUnit)) {
      return window.alert("Jumlah produk jadi harus bilangan bulat.");
    }

    setSaving(true);
    try {
      if (itemType === "PRODUCT") {
        await createTransaction({
          category: "WASTE",
          menuId: itemId,
          quantity,
          price: "",
          paymentMethod: "",
          wasteReason,
          notes: reason.trim(),
        });
        onSaved();
        onClose();
        return;
      }
      const payload: CreateAdjustmentParams = {
        category,
        itemType,
        itemId,
        quantity: quantityInNativeUnit,
        wasteReason: wasteReason || undefined,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-parang-text/20 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-lg bg-white rounded-xl shadow-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto animate-slide-up">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-outline bg-gray-50">
          <h2 className="text-lg font-bold text-parang-text">{title}</h2>
          <button type="button" onClick={onClose} className="p-1 text-parang-subtle hover:text-parang-text rounded-md hover:bg-gray-200 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">Item Type</span>
              <select 
                value={itemType} 
                onChange={(e) => {
                  setItemType(e.target.value as WastableType);
                  setItemId("");
                }} 
                className="input"
              >
                <option value="RAW">Raw Ingredient</option>
                <option value="PACKED">Packed Stock</option>
                <option value="PREPARED">Prepared Ingredient</option>
                {isWaste && <option value="PRODUCT">Produk jadi (menu)</option>}
              </select>
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">Select Item</span>
              <select value={itemId} onChange={(e) => setItemId(e.target.value)} className="input" required>
                <option value="">-- Choose Item --</option>
                {activePool.map(i => {
                  const name = itemType === "RAW" ? i.namaBahan : itemType === "PACKED" ? i.packName : itemType === "PRODUCT" ? i.menuName : i.name;
                  const { quantity: avail, unit } = getItemAvailability(itemType, i);
                  return (
                    <option key={i.id} value={i.id}>
                      {name}
                      {avail !== undefined && ` — ${formatQty(avail)} ${unit} tersedia`}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">Quantity</span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="input"
                placeholder="e.g. 50"
              />
              {alternativeUnits.length > 1 ? (
                <select
                  value={inputUnit || unitLabel}
                  onChange={(e) => setInputUnit(e.target.value)}
                  className="input w-24 shrink-0 text-sm"
                >
                  {alternativeUnits.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
              ) : (
                <span className="input w-24 shrink-0 flex items-center justify-center bg-gray-50 text-parang-subtle">
                  {unitLabel || "?"}
                </span>
              )}
            </div>
            {inputUnit && unitLabel && inputUnit !== unitLabel && quantity && (
              <p className="mt-1 text-xs text-parang-subtle">
                = {formatQty(quantityInNativeUnit)} {unitLabel}
              </p>
            )}
            {selectedItem && availableQuantity !== undefined && (
              <p className="mt-1 text-xs text-parang-subtle">
                Available: {formatQty(availableQuantity)} {unitLabel}
              </p>
            )}
            {itemType === "PRODUCT" && (
              <p className="mt-1 text-xs text-parang-subtle">
                Bahan di resepnya ikut dikurangi dari stok. Periksa dulu sebelum menyimpan, catatan
                produk jadi tidak bisa dihapus.
              </p>
            )}
          </label>

          {isWaste && (
            <label className="block">
              <span className="block text-sm font-medium text-parang-text mb-1.5">Alasan Waste</span>
              <select
                value={wasteReason}
                onChange={(e) => setWasteReason(e.target.value as WasteReason | "")}
                className="input"
                required
              >
                <option value="">-- Pilih alasan --</option>
                {WASTE_REASON_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            <span className="block text-sm font-medium text-parang-text mb-1.5">
              {isWaste ? `Catatan${noteRequired ? " (wajib)" : " (opsional)"}` : "Reason / Note"}
            </span>
            <input
              type="text"
              required={noteRequired}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="input"
              placeholder={isWaste ? "mis. kena senggol saat ramai" : "e.g. Testing, Daily ops"}
            />
          </label>

          <div className="flex justify-end gap-3 pt-4 border-t border-parang-outline">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-parang-neutral hover:text-parang-text hover:bg-gray-100 rounded-md">
              Cancel
            </button>
            <button type="submit" disabled={saving || !itemId} className="flex items-center gap-2 px-4 sm:px-6 py-2 bg-accent-primary hover:bg-accent-primaryDeep text-white text-sm font-medium rounded-md shadow-sm disabled:opacity-50 transition-colors">
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
