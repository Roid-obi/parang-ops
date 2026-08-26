import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";

interface ExportMenuProps {
  /** Exports the entire filtered dataset (every page, current
   * search/filters applied) — not just what's currently visible. */
  onExportExcel: () => Promise<void> | void;
  onExportPdf: () => Promise<void> | void;
  disabled?: boolean;
}

/**
 * The "Export" button used on Stock Purchase and Repacked Stock —
 * lets the user pick Excel (.xlsx) or PDF rather than assuming one
 * format. Always exports the full filtered list (every page matching
 * the current search/filters), not just the current page's cards.
 */
export default function ExportMenu({ onExportExcel, onExportPdf, disabled }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handlePick(fn: () => Promise<void> | void) {
    setOpen(false);
    setExporting(true);
    try {
      await fn();
    } finally {
      setExporting(false);
    }
  }

  const isDisabled = disabled || exporting;

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={isDisabled}
        className="flex items-center gap-2 px-4 py-2 rounded-md border border-parang-outline bg-white text-sm font-medium text-parang-text hover:bg-gray-50 disabled:opacity-50"
      >
        {exporting ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <Download className="w-4 h-4" />
        )}
        Export
      </button>

      {open && (
        <div className="absolute right-0 mt-1 w-48 bg-white rounded-lg border border-parang-outline/40 shadow-lg py-1 z-20">
          <button
            type="button"
            onClick={() => handlePick(onExportExcel)}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-parang-text hover:bg-gray-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export as Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => handlePick(onExportPdf)}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-parang-text hover:bg-gray-50"
          >
            <FileText className="w-3.5 h-3.5" />
            Export as PDF
          </button>
        </div>
      )}
    </div>
  );
}
