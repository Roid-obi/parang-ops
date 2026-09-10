import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, Pencil, Trash2 } from "lucide-react";

/**
 * Compact Edit/Delete menu behind a three-dot button, for table rows
 * where two always-visible text buttons crowd the row.
 *
 * Stops propagation on everything: these rows are themselves clickable
 * (they open a detail modal), so neither opening the menu nor picking
 * an action should also trigger the row.
 */
export default function RowActionsMenu({
  onEdit,
  onDelete,
  label,
}: {
  onEdit: () => void;
  onDelete: () => void;
  /** Item name, for the accessible button label. */
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (buttonRef.current && buttonRef.current.contains(e.target as Node)) return;
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setOpen(false);
    }
    
    function handleScroll() {
      setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleScroll);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleScroll);
    };
  }, [open]);

  let menu = null;
  if (open && buttonRef.current) {
    const rect = buttonRef.current.getBoundingClientRect();
    const menuHeight = 84; // approx height of menu (py-1 + 2 items)
    const goesOffBottom = rect.bottom + 4 + menuHeight > window.innerHeight;
    
    const style: React.CSSProperties = {
      position: 'fixed',
      top: goesOffBottom ? rect.top - menuHeight - 4 : rect.bottom + 4,
      right: window.innerWidth - rect.right,
      zIndex: 9999,
    };

    menu = createPortal(
      <div
        ref={menuRef}
        role="menu"
        style={style}
        className="w-36 bg-white rounded-md border border-parang-outline/40 shadow-lg py-1"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
            onEdit();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-parang-text hover:bg-gray-50"
        >
          <Pencil className="w-4 h-4 text-accent-primary" />
          Edit
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
            onDelete();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-status-error hover:bg-status-lowBg"
        >
          <Trash2 className="w-4 h-4" />
          Delete
        </button>
      </div>,
      document.body
    );
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="p-1.5 rounded-md text-parang-subtle hover:text-parang-text hover:bg-gray-100"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreVertical className="w-4 h-4" />
      </button>
      {menu}
    </>
  );
}
