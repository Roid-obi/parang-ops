import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import AuthLayout, { INK } from "./AuthLayout";
import PasswordInput from "./PasswordInput";

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return "Selamat pagi";
  if (h < 15) return "Selamat siang";
  if (h < 18) return "Selamat sore";
  return "Selamat malam";
}

/**
 * The app-wide gate: nothing else renders until the server accepts a
 * username + password (see App.tsx). The username is typed, never
 * picked from a list, so the login screen doesn't reveal who has an
 * account.
 */
export default function LoginScreen() {
  const { login, notice } = useAuth();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Isi username dan password dulu.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal masuk. Coba lagi sebentar.");
      setPassword("");
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <form onSubmit={handleSubmit} noValidate>
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl" style={{ color: INK }}>
          {greeting()}!
        </h1>
        <p className="mt-2 text-base font-medium" style={{ color: INK }}>
          Masuk dengan username dan password Anda.
        </p>

        {notice && !error && (
          <p role="status" className="mt-5 rounded-lg bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
            {notice}
          </p>
        )}

        <div className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-username" className="mb-1.5 block text-sm font-semibold" style={{ color: INK }}>
              Username
            </label>
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setError(null);
              }}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoFocus
              disabled={submitting}
              aria-invalid={!!error}
              className={`h-12 w-full rounded-lg border-2 bg-white px-4 text-base outline-none transition focus:ring-4 focus:ring-[#1D1202]/10 disabled:opacity-60 ${
                error ? "border-red-600" : "border-[#1D1202]/70 focus:border-[#1D1202]"
              }`}
              style={{ color: INK }}
            />
          </div>

          <PasswordInput
            id="login-password"
            label="Password"
            value={password}
            onChange={(v) => {
              setPassword(v);
              setError(null);
            }}
            autoComplete="current-password"
            disabled={submitting}
            invalid={!!error}
          />
        </div>

        <div className="mt-3 min-h-[1.5rem]">
          {error && (
            <p role="alert" className="text-sm font-medium text-red-700">
              {error}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="mt-2 h-14 w-full rounded-lg bg-[#1D1202] text-base font-bold text-white transition hover:bg-[#3a2a12] disabled:opacity-60"
        >
          {submitting ? "Memeriksa…" : "Masuk"}
        </button>

        <p className="mt-5 text-sm" style={{ color: INK, opacity: 0.75 }}>
          Lupa password atau belum punya akun? Hubungi owner.
        </p>
      </form>
    </AuthLayout>
  );
}
