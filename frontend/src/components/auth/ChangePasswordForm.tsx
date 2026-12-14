import { useState } from "react";
import { changePassword } from "../../api/auth";
import { useAuth } from "../../context/AuthContext";
import PasswordInput from "./PasswordInput";

const MIN_LENGTH = 8;

interface ChangePasswordFormProps {
  /** Wording for the forced first-login flow vs. a voluntary change. */
  forced?: boolean;
  onDone?: () => void;
  onCancel?: () => void;
}

/** Current password + new password twice. The server re-checks every
 * rule (length, common passwords, not equal to username). */
export default function ChangePasswordForm({ forced, onDone, onCancel }: ChangePasswordFormProps) {
  const { setUser, user } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!current) return setError(forced ? "Ketik password sementara dari owner." : "Ketik password saat ini.");
    if (next.length < MIN_LENGTH) return setError(`Password baru minimal ${MIN_LENGTH} karakter.`);
    if (user && next.toLowerCase() === user.username.toLowerCase()) {
      return setError("Password baru tidak boleh sama dengan username.");
    }
    if (next !== confirm) return setError("Ulangi password baru dengan sama persis.");

    setSubmitting(true);
    setError(null);
    try {
      const me = await changePassword(current, next);
      setUser(me);
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengganti password.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <PasswordInput
        id="cp-current"
        label={forced ? "Password sementara" : "Password saat ini"}
        value={current}
        onChange={(v) => {
          setCurrent(v);
          setError(null);
        }}
        autoComplete="current-password"
        autoFocus
        disabled={submitting}
      />
      <PasswordInput
        id="cp-new"
        label="Password baru"
        value={next}
        onChange={(v) => {
          setNext(v);
          setError(null);
        }}
        autoComplete="new-password"
        disabled={submitting}
        hint={`Minimal ${MIN_LENGTH} karakter. Hindari yang mudah ditebak seperti 12345678 atau nama kedai.`}
      />
      <PasswordInput
        id="cp-confirm"
        label="Ulangi password baru"
        value={confirm}
        onChange={(v) => {
          setConfirm(v);
          setError(null);
        }}
        autoComplete="new-password"
        disabled={submitting}
        invalid={confirm.length > 0 && confirm !== next}
      />

      <div className="min-h-[1.5rem]">
        {error && (
          <p role="alert" className="text-sm font-medium text-red-700">
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="h-12 rounded-lg border-2 border-[#1D1202]/30 px-5 text-base font-semibold text-[#1D1202] hover:bg-gray-50"
          >
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="h-12 rounded-lg bg-[#1D1202] px-6 text-base font-bold text-white hover:bg-[#3a2a12] disabled:opacity-60 sm:min-w-[12rem]"
        >
          {submitting ? "Menyimpan…" : "Simpan password baru"}
        </button>
      </div>
    </form>
  );
}
