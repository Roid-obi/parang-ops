import { useCallback, useEffect, useState } from "react";
import { fetchStockOpnames } from "../../api/stockOpname";
import { useRefreshOnShow } from "../../context/PageActivityContext";
import { StockOpnameListResponse } from "../../types/stockOpname";
import CapsuleBadge from "../CapsuleBadge";
import Pagination from "../Pagination";
import { formatDateTime, formatRupiahDelta } from "./format";
import OpnameDetailModal from "./OpnameDetailModal";

interface OpnameHistoryProps {
  openId: string | null;
  onOpen: (id: string | null) => void;
}

export default function OpnameHistory({ openId, onOpen }: OpnameHistoryProps) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<StockOpnameListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await fetchStockOpnames(page));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat riwayat stok opname.");
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);
  useRefreshOnShow(load);

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">{error}</p>
      )}
      {!data && !error && <p className="text-sm text-parang-subtle">Memuat riwayat...</p>}
      {data?.items.length === 0 && (
        <p className="text-sm text-parang-subtle">Belum pernah ada stok opname.</p>
      )}
      {data && data.items.length > 0 && (
        <>
          <ul className="divide-y divide-parang-divider rounded-lg border border-parang-divider bg-white">
            {data.items.map((opname) => (
              <li key={opname.id}>
                <button
                  type="button"
                  onClick={() => onOpen(opname.id)}
                  className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left hover:bg-gray-50 sm:px-5"
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-parang-text">
                      {formatDateTime(opname.countedAt)}
                    </span>
                    <span className="block text-xs text-parang-subtle">
                      {opname.countedBy} · {opname.itemCount} barang
                    </span>
                    <span className="mt-1 block font-mono text-sm text-parang-text">
                      Selisih {formatRupiahDelta(opname.valueAfter - opname.valueBefore)}
                    </span>
                  </span>
                  <CapsuleBadge
                    text={opname.isComplete ? "Lengkap" : "Sebagian"}
                    tone={opname.isComplete ? "success" : "warning"}
                  />
                </button>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={data.pagination.totalPages} onChange={setPage} />
        </>
      )}
      {openId && <OpnameDetailModal opnameId={openId} onClose={() => onOpen(null)} />}
    </div>
  );
}
