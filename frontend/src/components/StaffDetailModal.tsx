import { useState } from "react";
import { Pencil, Trash2, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { deleteStaff } from "../api/staff";
import StaffAvatar from "./StaffAvatar";
import {
  DAY_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  POSITION_LABELS,
  Staff,
} from "../types/staff";

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

interface StaffDetailModalProps {
  staff: Staff;
  onClose: () => void;
  /** Opens the Edit Staff form for this staff member. */
  onEdit?: (staff: Staff) => void;
  /** Called after an OWNER deletes someone else's profile. */
  onDeleted?: () => void;
}

export default function StaffDetailModal({ staff, onClose, onEdit, onDeleted }: StaffDetailModalProps) {
  const auth = useAuth();
  // Edit / Delete: your own profile, or anyone's for an OWNER (the API
  // enforces the same rule).
  const isOwnAccount = auth.staff?.id === staff.id;
  const canManage = isOwnAccount || auth.user?.role === "OWNER";
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    if (!deletePassword) {
      setDeleteError("Ketik password akun Anda untuk konfirmasi.");
      return;
    }
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteStaff(staff.id, deletePassword);
      if (isOwnAccount) {
        // Your own login went with the profile — back to the login screen.
        await auth.logout();
      } else {
        onDeleted?.();
        onClose();
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Terjadi kesalahan.");
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-3 sm:p-4 animate-fade-in">
      <div className="bg-white rounded-lg shadow-xl w-full max-w-lg animate-scale-in max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-parang-divider sticky top-0 bg-white">
          <h2 className="text-lg font-semibold text-parang-text">Staff Details</h2>
          <div className="flex items-center gap-3">
            {onEdit && canManage && (
              <button
                type="button"
                onClick={() => onEdit(staff)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-parang-outline text-sm font-medium text-parang-text hover:bg-gray-50"
              >
                <Pencil className="w-4 h-4" />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-parang-subtle hover:text-parang-text"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-5">
          <div className="flex items-center gap-4 mb-6">
            <StaffAvatar photoUrl={staff.photoUrl} alt={staff.nickname} />
            <div>
              <h3 className="text-xl font-bold text-parang-text">{staff.nickname}</h3>
              <p className="text-sm text-parang-subtle">{staff.fullName}</p>
            </div>
            <span
              className={`ml-auto text-[10px] font-bold tracking-wide px-2.5 py-1 rounded-full shrink-0 ${
                staff.employmentType === "FULL_TIME"
                  ? "bg-status-instockBg text-status-instock"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {EMPLOYMENT_TYPE_LABELS[staff.employmentType].toUpperCase()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 mb-6">
            <Detail label="Position" value={POSITION_LABELS[staff.position]} />
            <Detail label="Staff Since" value={formatDate(staff.createdAt)} />
          </div>

          <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-2">
            Flexible Schedule
          </p>
          {staff.schedules.length === 0 ? (
            <p className="text-sm text-parang-subtle">No shifts scheduled.</p>
          ) : (
            <div className="border border-parang-divider rounded-lg overflow-hidden">
              {staff.schedules.map((s, idx) => (
                <div
                  key={s.id}
                  className={`flex items-center justify-between px-4 py-2.5 text-sm ${
                    idx % 2 === 1 ? "bg-gray-50/60" : ""
                  }`}
                >
                  <span className="font-medium text-parang-text">{DAY_LABELS[s.day]}</span>
                  <span className="font-mono text-parang-text">
                    {s.startTime} - {s.endTime}
                  </span>
                </div>
              ))}
            </div>
          )}

          {canManage && (
            <div className="mt-6 pt-4 border-t border-parang-divider">
              {!confirmingDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="flex items-center gap-2 text-sm font-medium text-status-low hover:underline"
                >
                  <Trash2 className="w-4 h-4" />
                  {isOwnAccount ? "Hapus profil & akun saya" : `Hapus profil ${staff.nickname}`}
                </button>
              ) : (
                <div className="rounded-lg border border-status-low/40 bg-status-lowBg p-4 space-y-3">
                  <p className="text-sm text-parang-text">
                    {isOwnAccount
                      ? "Profil, jadwal, dan akun login Anda akan dihapus, lalu Anda keluar dari aplikasi."
                      : `Profil, jadwal, dan akun login ${staff.nickname} akan dihapus.`}{" "}
                    Riwayat absensi tetap disimpan. Tindakan ini tidak bisa dibatalkan.
                  </p>
                  <label className="block">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-parang-subtle mb-1.5">
                      Ketik password Anda untuk konfirmasi
                    </span>
                    <input
                      type="password"
                      autoComplete="current-password"
                      autoFocus
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      className="input h-12"
                    />
                  </label>
                  {deleteError && <p className="text-sm text-status-low">{deleteError}</p>}
                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingDelete(false);
                        setDeletePassword("");
                        setDeleteError(null);
                      }}
                      className="px-4 py-2 rounded-md border border-parang-outline bg-white text-parang-text text-sm font-medium hover:bg-gray-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={deleting}
                      className="px-4 py-2 rounded-md bg-status-low text-white text-sm font-medium hover:opacity-90 disabled:opacity-50"
                    >
                      {deleting ? "Menghapus…" : "Hapus"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-parang-subtle uppercase tracking-wide mb-1 font-mono">
        {label}
      </p>
      <p className="text-sm font-medium text-parang-text">{value}</p>
    </div>
  );
}
