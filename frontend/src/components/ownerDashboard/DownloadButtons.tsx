import { useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { OwnerDashboard } from "../../types/ownerDashboard";
import { downloadExcel } from "./downloadExcel";
import { downloadPdf } from "./downloadPdf";
import { buildOwnerReport } from "./report";

const FORMATS = [
  { label: "Unduh PDF", Icon: FileText, download: downloadPdf },
  { label: "Unduh Excel", Icon: FileSpreadsheet, download: downloadExcel },
];

/** `data` is null while the chosen month is still loading. */
export default function DownloadButtons({ data }: { data: OwnerDashboard | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function handleDownload({ label, download }: (typeof FORMATS)[number]) {
    if (!data) return;
    setBusy(label);
    setFailed(false);
    try {
      await download(buildOwnerReport(data));
    } catch (error) {
      console.error("Dashboard Owner download failed:", error);
      setFailed(true);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="w-full sm:w-auto">
      <div className="grid grid-cols-2 gap-3">
        {FORMATS.map((format) => {
          const isBusy = busy === format.label;
          const Icon = isBusy ? Loader2 : format.Icon;
          return (
            <button
              key={format.label}
              type="button"
              onClick={() => handleDownload(format)}
              disabled={!data || busy !== null}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-md border border-parang-outline bg-white px-4 text-sm font-medium text-parang-text hover:bg-gray-50 disabled:opacity-50"
            >
              <Icon className={`h-4 w-4 shrink-0 ${isBusy ? "animate-spin" : ""}`} />
              {format.label}
            </button>
          );
        })}
      </div>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-status-low">
          File gagal dibuat. Periksa internet, lalu coba lagi.
        </p>
      )}
    </div>
  );
}
