import { Plus } from "lucide-react";
import ExportMenu from "../ExportMenu";

interface SupplierToolbarProps {
  onExportExcel: () => void | Promise<void>;
  onExportPdf: () => void | Promise<void>;
  onNewSupplier: () => void;
}

/**
 * The title-row action buttons — Export + New Supplier. Search and
 * the Filter dropdown live in the shared `TopBar` instead (this app's
 * established pattern for every Master Data page, see Category
 * List/Products/Preparation Log), so they're not part of this
 * component even though the spec's own wireframe groups all four
 * under one "toolbar."
 *
 * Labeled "New Supplier" (not "New Item") to match the spec's own
 * text ("New Supplier Button") and the modal's own title ("Add New
 * Supplier") — the reference screenshot's button reads "+ New Item"
 * and also shows a "Reset" button neither described anywhere in the
 * written spec, which looks like it was copied from the Stock List
 * screenshot and not fully adapted (similar to that modal's "Save
 * Category" button) — reproduced here as the spec actually describes
 * it rather than that apparent leftover.
 */
export default function SupplierToolbar({
  onExportExcel,
  onExportPdf,
  onNewSupplier,
}: SupplierToolbarProps) {
  return (
    <div className="flex items-center gap-3">
      <ExportMenu onExportExcel={onExportExcel} onExportPdf={onExportPdf} />
      <button
        type="button"
        onClick={onNewSupplier}
        className="flex items-center gap-2 px-4 py-2 rounded-md bg-accent-primary text-white text-sm font-medium hover:bg-accent-primaryDeep"
      >
        <Plus className="w-4 h-4" />
        New Supplier
      </button>
    </div>
  );
}
