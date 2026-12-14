import { useState } from "react";
import { LogIn, LogOut, X } from "lucide-react";
import { checkIn, checkOut } from "../api/attendance";
import { useAuth } from "../context/AuthContext";
import StaffAvatar from "./StaffAvatar";

interface CheckInOutModalProps {
  mode: "check-in" | "check-out";
  onClose: () => void;
  onDone: (message: string) => void;
}

/**
 * Confirms attendance for the person who is logged in — there is no
 * name picker and no PIN: the server records it for the account's own
 * staff profile, so nobody can clock in for a colleague. On a shared
 * tablet the flow is: log in → Absen → Keluar.
 */
export default function CheckInOutModal({ mode, onClose, onDone }: CheckInOutModalProps) {
  const { user } = useAuth();
  // Only a real linked staff profile can record attendance.
  const staff = user?.staff ?? null;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isIn = mode === "check-in";

  async function handleConfirm() {
    setSubmitting(true);
    setError(null);
    try {
      const log = isIn ? await checkIn() : await checkOut();
      const name = staff?.nickname ?? user?.displayName ?? "Anda";
      onDone(
        isIn
          ? `${name} berhasil absen masuk.`
          : `${name} berhasil absen pulang — ${log.totalMinutes ?? 0} menit tercatat.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Absen gagal. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-md animate-scale-in">
        <div className="flex items-center justify-between px-5 py-4 border-b border-parang-divider">
          <h2 className="text-lg font-semibold text-parang-text">
            {isIn ? "Absen masuk" : "Absen pulang"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 flex h-12 w-12 items-center justify-center text-parang-subtle hover:text-parang-text"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-5 space-y-4">
          {staff ? (
            <div className="flex items-center gap-4">
              <StaffAvatar photoUrl={staff.photoUrl} alt={staff.nickname} />
              <div className="min-w-0">
                <p className="text-xl font-bold text-parang-text truncate">{staff.nickname}</p>
                <p className="text-sm text-parang-subtle truncate">{staff.fullName}</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-parang-text bg-amber-50 rounded-md px-3 py-2.5">
              Akun <span className="font-semibold">{user?.username}</span> belum terhubung ke data
              staf, jadi belum bisa absen. Minta owner menghubungkannya di menu Pengguna.
            </p>
          )}

          {staff && (
            <p className="text-base text-parang-text">
              {isIn
                ? "Catat jam masuk Anda sekarang?"
                : "Catat jam pulang Anda sekarang?"}
              <span className="block text-sm text-parang-subtle mt-1">
                Bukan Anda? Tekan Batal lalu Keluar, kemudian masuk dengan akun Anda sendiri.
              </span>
            </p>
          )}

          {error && (
            <p role="alert" className="text-sm text-status-low bg-status-lowBg rounded-md px-3 py-2">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-3 px-5 py-4 border-t border-parang-divider bg-gray-50 rounded-b-lg sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-12 px-5 rounded-lg border border-parang-outline bg-white text-parang-text text-base font-medium hover:bg-gray-50"
          >
            Batal
          </button>
          {staff && (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="h-14 px-6 rounded-lg bg-accent-primary text-white text-base font-bold hover:bg-accent-primaryDeep disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isIn ? <LogIn className="w-5 h-5" /> : <LogOut className="w-5 h-5" />}
              {submitting ? "Menyimpan…" : isIn ? "Ya, absen masuk" : "Ya, absen pulang"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
