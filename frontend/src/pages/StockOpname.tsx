import { useState } from "react";
import SegmentedToggle from "../components/SegmentedToggle";
import TopBar from "../components/TopBar";
import CountSheet from "../components/stockOpname/CountSheet";
import OpnameHistory from "../components/stockOpname/OpnameHistory";

export default function StockOpnamePage() {
  const [view, setView] = useState<"count" | "history">("count");
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <main className="page-main min-w-0 flex-1 animate-fade-in-up">
      <TopBar
        breadcrumb={
          <>
            Main <span className="mx-1">›</span> Inventory
          </>
        }
      />
      <h1 className="mb-4 text-2xl font-bold text-parang-text sm:text-3xl">Stok Opname</h1>
      <div className="mb-5">
        <SegmentedToggle
          options={[
            { value: "count", label: "Hitung Stok" },
            { value: "history", label: "Riwayat" },
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {view === "count" ? (
        <CountSheet
          onSaved={(id) => {
            setOpenId(id);
            setView("history");
          }}
        />
      ) : (
        <OpnameHistory openId={openId} onOpen={setOpenId} />
      )}
    </main>
  );
}
