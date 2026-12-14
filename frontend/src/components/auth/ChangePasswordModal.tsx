import { useState } from "react";
import { createPortal } from "react-dom";
import { KeyRound, X } from "lucide-react";
import ChangePasswordForm from "./ChangePasswordForm";

/** Voluntary password change, opened from the sidebar. Other devices
 * logged in to the same account are signed out by the server. */
export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [done, setDone] = useState(false);
  // Portalled to <body>: the sidebar that opens it can sit inside a
  // transformed drawer, which would otherwise trap position:fixed.
  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-3 animate-fade-in sm:p-4">
      <div className="w-full max-w-md rounded-lg bg-white shadow-xl animate-scale-in max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
        <div className="flex items-start justify-between border-b border-parang-divider px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-info-container">
              <KeyRound className="h-4 w-4 text-parang-text" />
            </span>
            <h2 className="text-lg font-semibold text-parang-text">Ganti password</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 flex h-12 w-12 items-center justify-center text-parang-subtle hover:text-parang-text"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="px-5 py-5">
          {done ? (
            <div className="space-y-4">
              <p className="rounded-lg bg-status-instockBg px-4 py-3 text-sm font-medium text-status-instock">
                Password berhasil diganti. Perangkat lain yang masuk dengan akun ini sudah dikeluarkan.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="h-12 w-full rounded-lg bg-[#1D1202] text-base font-bold text-white"
              >
                Selesai
              </button>
            </div>
          ) : (
            <ChangePasswordForm onDone={() => setDone(true)} onCancel={onClose} />
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
