import { useCallback, useEffect, useState } from "react";
import { fetchCountSheet, saveStockOpname, StockChangedError } from "../../api/stockOpname";
import { useRefreshOnShow } from "../../context/PageActivityContext";
import { CountableItem } from "../../types/stockOpname";
import CountRow from "./CountRow";
import { CountDraft, countedQuantity, itemKey, readDraft, writeDraft } from "./countDraft";
import ReviewModal from "./ReviewModal";

interface CountSheetProps {
  /** Receives the saved count's id. */
  onSaved: (id: string) => void;
}

export default function CountSheet({ onSaved }: CountSheetProps) {
  const [items, setItems] = useState<CountableItem[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [draft, setDraft] = useState<CountDraft>(readDraft);
  const [search, setSearch] = useState("");
  const [onlyUncounted, setOnlyUncounted] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const sheet = await fetchCountSheet();
      setItems(sheet.items);
      setWarnings(sheet.warnings);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar barang.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useRefreshOnShow(load);

  if (!items) {
    return error ? (
      <div className="rounded-md bg-status-lowBg px-4 py-3">
        <p className="text-sm text-status-low">{error}</p>
        <button
          type="button"
          onClick={load}
          className="mt-2 min-h-[48px] rounded-md bg-accent-primary px-4 text-sm font-medium text-white"
        >
          Coba lagi
        </button>
      </div>
    ) : (
      <p className="text-sm text-parang-subtle">Memuat daftar barang...</p>
    );
  }

  const counted: { item: CountableItem; quantity: number }[] = [];
  const uncounted: CountableItem[] = [];
  for (const item of items) {
    const quantity = countedQuantity(item, draft[itemKey(item)]);
    if (quantity === null) uncounted.push(item);
    else counted.push({ item, quantity });
  }
  const uncountedEmpty = uncounted.filter((item) => item.stock === 0);

  const query = search.trim().toLowerCase();
  const groups = new Map<string, CountableItem[]>();
  for (const item of onlyUncounted ? uncounted : items) {
    if (!item.name.toLowerCase().includes(query)) continue;
    const group = groups.get(item.category);
    if (group) group.push(item);
    else groups.set(item.category, [item]);
  }

  function changeDraft(next: CountDraft) {
    setDraft(next);
    writeDraft(next);
  }

  function updateItem(item: CountableItem, packs: string, loose: string) {
    const next = { ...draft };
    if (packs === "" && loose === "") delete next[itemKey(item)];
    else next[itemKey(item)] = { packs, loose, expected: item.stock };
    changeDraft(next);
  }

  function confirmEmpty() {
    const next = { ...draft };
    for (const item of uncountedEmpty) {
      next[itemKey(item)] = { packs: "", loose: "0", expected: 0 };
    }
    changeDraft(next);
  }

  async function handleSave(note: string) {
    setSaving(true);
    setError(null);
    try {
      const opname = await saveStockOpname(
        counted.map(({ item, quantity }) => ({
          itemType: item.itemType,
          itemId: item.itemId,
          counted: quantity,
          expected: item.stock,
        })),
        note
      );
      changeDraft({});
      onSaved(opname.id);
    } catch (err) {
      if (err instanceof StockChangedError) {
        // The fresh stock marks the counts that must be redone.
        await load();
        setReviewing(false);
      }
      setError(err instanceof Error ? err.message : "Gagal menyimpan stok opname.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {warnings.length > 0 && (
        <div className="rounded-md bg-accent-warningBg px-4 py-3 text-sm text-amber-900">
          <p className="font-semibold">Bereskan dulu sebelum menghitung</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-sm text-parang-subtle">
        Isi jumlah yang benar-benar ada. Barang yang habis diisi 0. Hitungan tersimpan di perangkat
        ini sampai kamu menyimpannya.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari barang..."
          aria-label="Cari barang"
          className="input min-h-[48px] flex-1 basis-52 bg-white"
        />
        <label className="flex min-h-[48px] items-center gap-2 text-sm text-parang-text">
          <input
            type="checkbox"
            checked={onlyUncounted}
            onChange={(e) => setOnlyUncounted(e.target.checked)}
            className="h-5 w-5"
          />
          Belum dihitung saja
        </label>
      </div>

      {error && !reviewing && (
        <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">{error}</p>
      )}

      {uncountedEmpty.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-parang-divider bg-white px-4 py-3">
          <p className="min-w-0 flex-1 basis-56 text-sm text-parang-text">
            {uncountedEmpty.length} barang yang belum dihitung stoknya 0 di sistem.
          </p>
          <button
            type="button"
            onClick={confirmEmpty}
            className="min-h-[48px] rounded-md border border-parang-outline px-4 text-sm font-medium text-parang-text hover:bg-gray-50"
          >
            Sudah dicek, semua memang habis
          </button>
        </div>
      )}

      {groups.size === 0 && (
        <p className="text-sm text-parang-subtle">Tidak ada barang yang cocok.</p>
      )}
      {[...groups].map(([category, groupItems]) => (
        <section key={category} className="rounded-lg border border-parang-divider bg-white">
          <h2 className="border-b border-parang-divider px-4 py-3 text-sm font-semibold text-parang-text sm:px-5">
            {category}
          </h2>
          <ul className="divide-y divide-parang-divider">
            {groupItems.map((item) => (
              <CountRow
                key={itemKey(item)}
                item={item}
                entry={draft[itemKey(item)]}
                onChange={(packs, loose) => updateItem(item, packs, loose)}
              />
            ))}
          </ul>
        </section>
      ))}

      <div className="sticky bottom-3 z-10 flex items-center justify-between gap-4 rounded-lg border border-parang-divider bg-white px-4 py-3 shadow-lg">
        <p className="font-mono text-sm text-parang-text">
          {counted.length}/{items.length} dihitung
        </p>
        <button
          type="button"
          disabled={counted.length === 0}
          onClick={() => {
            setError(null);
            setReviewing(true);
          }}
          className="min-h-[48px] rounded-md bg-accent-primary px-4 text-sm font-medium text-white hover:bg-accent-primaryDeep disabled:opacity-50"
        >
          Periksa &amp; simpan
        </button>
      </div>

      {reviewing && (
        <ReviewModal
          counted={counted}
          uncountedCount={uncounted.length}
          saving={saving}
          error={error}
          onCancel={() => setReviewing(false)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
