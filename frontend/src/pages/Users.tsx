import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, LogOut, Pencil, Plus, ShieldCheck, UserPlus, X } from "lucide-react";
import TopBar from "../components/TopBar";
import PageHeader from "../components/PageHeader";
import {
  Account,
  AccountStaff,
  AuthEvent,
  createAccount,
  fetchAccounts,
  fetchAuthEvents,
  resetAccountPassword,
  revokeAccountSessions,
  updateAccount,
} from "../api/accounts";
import {
  AccountRole,
  AccountTask,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  TASK_DESCRIPTIONS,
  TASK_LABELS,
} from "../types/auth";
import { POSITION_LABELS, StaffPosition } from "../types/staff";
import { DatabaseTab } from "../types/navigation";
import { useAuth } from "../context/AuthContext";
import { useRefreshOnShow } from "../context/PageActivityContext";

/** Agreed default mapping from job title to permission level; the owner
 * can still pick any role per account. */
function suggestedRole(position: StaffPosition | undefined): AccountRole {
  if (position === "CEO" || position === "COO") return "OWNER";
  if (position === "ACCOUNTING" || position === "PURCHASING" || position === "HEAD_INVENTORY") return "ADMIN";
  return "OPS";
}

function suggestedUsername(nickname: string) {
  return nickname
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 30);
}

function formatDateTime(iso: string | null) {
  if (!iso) return "belum pernah";
  return new Date(iso).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const ROLE_BADGE: Record<AccountRole, string> = {
  OWNER: "bg-[#1D1202] text-white",
  ADMIN: "bg-info-container text-parang-text",
  OPS: "bg-gray-100 text-parang-text",
};

const EVENT_LABELS: Record<AuthEvent["type"], string> = {
  LOGIN_SUCCESS: "Masuk",
  LOGIN_FAILED: "Gagal masuk",
  ACCOUNT_LOCKED: "Akun dikunci",
  LOGOUT: "Keluar",
  PASSWORD_CHANGED: "Ganti password",
  PASSWORD_RESET: "Password direset",
  SESSIONS_REVOKED: "Dikeluarkan dari semua perangkat",
};

type FormState =
  | { mode: "create"; staff?: AccountStaff }
  | { mode: "edit"; account: Account };

interface UsersPageProps {
  onNavigateTab: (page: DatabaseTab) => void;
}

/**
 * Pengguna — OWNER only (the API answers 403 to anyone else). Creates
 * logins with a temporary password, links them to a staff profile,
 * sets the role, resets passwords, signs people out, and revokes access.
 */
export default function UsersPage(_props: UsersPageProps) {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [staffWithoutAccount, setStaffWithoutAccount] = useState<AccountStaff[]>([]);
  const [events, setEvents] = useState<AuthEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [tempPassword, setTempPassword] = useState<{ username: string; password: string } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; action: () => Promise<void> } | null>(
    null
  );

  const load = useCallback(async () => {
    try {
      const [list, log] = await Promise.all([fetchAccounts(), fetchAuthEvents(30)]);
      setAccounts(list.items);
      setStaffWithoutAccount(list.staffWithoutAccount);
      setEvents(log);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar pengguna.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useRefreshOnShow(load);

  function askReset(account: Account) {
    setConfirm({
      title: `Reset password ${account.username}?`,
      body: "Password lama tidak berlaku lagi, akun dibuka bila sedang terkunci, dan semua perangkat yang masuk dengan akun ini dikeluarkan. Anda akan mendapat password sementara baru.",
      action: async () => {
        const password = await resetAccountPassword(account.id);
        setTempPassword({ username: account.username, password });
        await load();
      },
    });
  }

  function askRevoke(account: Account) {
    setConfirm({
      title: `Keluarkan ${account.username} dari semua perangkat?`,
      body: "Akun tetap aktif. Pengguna dapat masuk kembali dengan password yang sama.",
      action: async () => {
        await revokeAccountSessions(account.id);
        setToast(`${account.username} sudah dikeluarkan dari semua perangkat.`);
        await load();
      },
    });
  }

  function askToggleActive(account: Account) {
    const deactivate = account.isActive;
    setConfirm({
      title: deactivate ? `Nonaktifkan ${account.username}?` : `Aktifkan lagi ${account.username}?`,
      body: deactivate
        ? "Akses dicabut saat ini juga: semua perangkat yang masuk dengan akun ini langsung keluar dan tidak dapat masuk kembali."
        : "Pengguna dapat masuk kembali dengan password terakhir.",
      action: async () => {
        await updateAccount(account.id, { isActive: !account.isActive });
        setToast(deactivate ? `${account.username} dinonaktifkan.` : `${account.username} aktif kembali.`);
        await load();
      },
    });
  }

  return (
    <>
      <main className="page-main flex-1 min-w-0 animate-fade-in-up">
        <PageHeader>
          <TopBar breadcrumb={<>Main <span className="mx-1">›</span> Pengguna</>} />
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-parang-text">Pengguna</h1>
              <p className="text-sm text-parang-subtle mt-1">
                Akun login (username + password) untuk setiap staf. Hanya owner yang bisa membuka halaman ini.
              </p>
            </div>
            <button
              onClick={() => setForm({ mode: "create" })}
              className="flex h-12 items-center gap-2 px-5 rounded-lg bg-accent-primary text-white text-base font-semibold hover:bg-accent-primaryDeep"
            >
              <Plus className="w-5 h-5" />
              Tambah akun
            </button>
          </div>
        </PageHeader>

        {toast && (
          <div className="mb-4 flex items-start justify-between gap-3 rounded-md bg-info-container px-4 py-2.5 text-sm text-parang-text">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} aria-label="Tutup pesan" className="shrink-0">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {error && <p className="mb-4 rounded-md bg-status-lowBg px-4 py-2.5 text-sm text-status-low">{error}</p>}

        {staffWithoutAccount.length > 0 && (
          <section className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 sm:p-5">
            <h2 className="font-semibold text-parang-text">
              Staf belum punya akun ({staffWithoutAccount.length})
            </h2>
            <p className="text-sm text-parang-subtle mb-3">
              Mereka belum bisa masuk atau absen sampai akunnya dibuat.
            </p>
            <div className="flex flex-wrap gap-2">
              {staffWithoutAccount.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setForm({ mode: "create", staff: s })}
                  className="flex min-h-[48px] items-center gap-2 rounded-lg border border-parang-outline bg-white px-4 text-sm font-medium text-parang-text hover:bg-gray-50"
                >
                  <UserPlus className="h-4 w-4" />
                  {s.nickname}
                  <span className="text-parang-subtle">· {POSITION_LABELS[s.position]}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {loading && accounts.length === 0 ? (
          <p className="text-sm text-parang-subtle">Memuat…</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {accounts.map((a) => (
              <AccountCard
                key={a.id}
                account={a}
                isMe={a.id === user?.accountId}
                onEdit={() => setForm({ mode: "edit", account: a })}
                onReset={() => askReset(a)}
                onRevoke={() => askRevoke(a)}
                onToggleActive={() => askToggleActive(a)}
              />
            ))}
          </div>
        )}

        <section className="mt-8 rounded-lg border border-parang-outline/30 bg-white shadow-sm">
          <h2 className="px-4 sm:px-6 pt-4 pb-2 font-semibold text-parang-text">Riwayat login terakhir</h2>
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="sticky top-0 bg-info-container/60 text-left text-[11px] uppercase tracking-wide text-parang-subtle">
                <tr>
                  <th className="px-4 sm:px-6 py-2 font-semibold">Waktu</th>
                  <th className="px-3 py-2 font-semibold">Username</th>
                  <th className="px-3 py-2 font-semibold">Kejadian</th>
                  <th className="px-3 py-2 font-semibold">Oleh</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id} className="border-t border-parang-divider">
                    <td className="px-4 sm:px-6 py-2 font-mono text-parang-text whitespace-nowrap">
                      {formatDateTime(e.createdAt)}
                    </td>
                    <td className="px-3 py-2 text-parang-text">{e.username}</td>
                    <td
                      className={`px-3 py-2 ${
                        e.type === "LOGIN_FAILED" || e.type === "ACCOUNT_LOCKED"
                          ? "font-semibold text-status-low"
                          : "text-parang-text"
                      }`}
                    >
                      {EVENT_LABELS[e.type]}
                    </td>
                    <td className="px-3 py-2 text-parang-subtle">{e.actorName ?? "—"}</td>
                  </tr>
                ))}
                {events.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-4 text-parang-subtle">
                      Belum ada riwayat.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {form && (
        <AccountFormModal
          state={form}
          staffWithoutAccount={staffWithoutAccount}
          onClose={() => setForm(null)}
          onCreated={(username, password) => {
            setForm(null);
            setTempPassword({ username, password });
            void load();
          }}
          onSaved={(message) => {
            setForm(null);
            setToast(message);
            void load();
          }}
        />
      )}

      {tempPassword && (
        <TempPasswordModal
          username={tempPassword.username}
          password={tempPassword.password}
          onClose={() => setTempPassword(null)}
        />
      )}

      {confirm && (
        <ConfirmModal
          title={confirm.title}
          body={confirm.body}
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            await confirm.action();
            setConfirm(null);
          }}
        />
      )}
    </>
  );
}

function Badge({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`text-[11px] font-bold tracking-wide px-2.5 py-1 rounded-full ${className}`}>{children}</span>;
}

function AccountCard({
  account,
  isMe,
  onEdit,
  onReset,
  onRevoke,
  onToggleActive,
}: {
  account: Account;
  isMe: boolean;
  onEdit: () => void;
  onReset: () => void;
  onRevoke: () => void;
  onToggleActive: () => void;
}) {
  return (
    <div
      className={`rounded-lg border bg-white p-4 shadow-sm sm:p-5 ${
        account.isActive ? "border-parang-outline/30" : "border-dashed border-parang-outline opacity-75"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-lg font-bold text-parang-text">
            {account.displayName} {isMe && <span className="text-sm font-medium text-parang-subtle">(Anda)</span>}
          </p>
          <p className="truncate font-mono text-sm text-parang-subtle">{account.username}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge className={ROLE_BADGE[account.role]}>{ROLE_LABELS[account.role].toUpperCase()}</Badge>
          {!account.isActive && <Badge className="bg-gray-200 text-parang-text">NONAKTIF</Badge>}
          {account.lockedUntil && <Badge className="bg-status-lowBg text-status-low">TERKUNCI</Badge>}
          {account.isActive && account.mustChangePassword && (
            <Badge className="bg-amber-100 text-amber-900">BELUM GANTI PASSWORD</Badge>
          )}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
        <div>
          <dt className="inline text-parang-subtle">Staf: </dt>
          <dd className="inline text-parang-text">
            {account.staff ? `${account.staff.nickname} · ${POSITION_LABELS[account.staff.position]}` : "tidak terhubung"}
          </dd>
        </div>
        <div>
          <dt className="inline text-parang-subtle">Tugas: </dt>
          <dd className="inline text-parang-text">
            {account.tasks.map((task) => TASK_LABELS[task]).join(", ") || "tanpa portal"}
          </dd>
        </div>
        <div>
          <dt className="inline text-parang-subtle">Terakhir masuk: </dt>
          <dd className="inline text-parang-text">{formatDateTime(account.lastLoginAt)}</dd>
        </div>
        <div>
          <dt className="inline text-parang-subtle">Sedang masuk di: </dt>
          <dd className="inline text-parang-text">{account.activeSessions} perangkat</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton icon={<Pencil className="h-4 w-4" />} onClick={onEdit}>
          Ubah
        </ActionButton>
        <ActionButton icon={<KeyRound className="h-4 w-4" />} onClick={onReset}>
          Reset password
        </ActionButton>
        {account.activeSessions > 0 && !isMe && (
          <ActionButton icon={<LogOut className="h-4 w-4" />} onClick={onRevoke}>
            Keluarkan
          </ActionButton>
        )}
        {!isMe && (
          <ActionButton onClick={onToggleActive} danger={account.isActive}>
            {account.isActive ? "Nonaktifkan" : "Aktifkan"}
          </ActionButton>
        )}
      </div>
    </div>
  );
}

function ActionButton({
  icon,
  children,
  onClick,
  danger,
}: {
  icon?: React.ReactNode;
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-12 items-center gap-2 rounded-lg border px-4 text-sm font-medium ${
        danger
          ? "ml-auto border-status-low/40 text-status-low hover:bg-status-lowBg"
          : "border-parang-outline text-parang-text hover:bg-gray-50"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3 animate-fade-in sm:p-4">
      <div className="w-full max-w-lg rounded-lg bg-white shadow-xl animate-scale-in max-h-[calc(100dvh-1.5rem)] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-parang-divider px-5 py-3">
          <h2 className="text-lg font-semibold text-parang-text">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 flex h-12 w-12 items-center justify-center text-parang-subtle hover:text-parang-text"
            aria-label="Tutup"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function AccountFormModal({
  state,
  staffWithoutAccount,
  onClose,
  onCreated,
  onSaved,
}: {
  state: FormState;
  staffWithoutAccount: AccountStaff[];
  onClose: () => void;
  onCreated: (username: string, temporaryPassword: string) => void;
  onSaved: (message: string) => void;
}) {
  const editing = state.mode === "edit" ? state.account : null;
  const presetStaff = state.mode === "create" ? state.staff : undefined;

  const [staffId, setStaffId] = useState<string>(editing?.staff?.id ?? presetStaff?.id ?? "");
  const [username, setUsername] = useState(
    editing?.username ?? (presetStaff ? suggestedUsername(presetStaff.nickname) : "")
  );
  const [displayName, setDisplayName] = useState(editing?.displayName ?? presetStaff?.fullName ?? "");
  const [role, setRole] = useState<AccountRole>(editing?.role ?? suggestedRole(presetStaff?.position));
  const [tasks, setTasks] = useState<AccountTask[]>(editing?.tasks ?? []);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Staff that can be linked: those without an account, plus the one
  // already linked to this account when editing.
  const staffOptions: AccountStaff[] = [
    ...(editing?.staff ? [editing.staff] : []),
    ...staffWithoutAccount,
  ];

  function pickStaff(id: string) {
    setStaffId(id);
    const s = staffOptions.find((x) => x.id === id);
    if (!s || editing) return;
    if (!username) setUsername(suggestedUsername(s.nickname));
    setDisplayName(s.fullName);
    setRole(suggestedRole(s.position));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
      setError("Username 3–30 karakter: huruf, angka, titik, garis bawah, atau tanda hubung. Tanpa spasi.");
      return;
    }
    if (!staffId && !displayName.trim()) {
      setError("Pilih staf atau isi nama tampilan.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (editing) {
        await updateAccount(editing.id, {
          username: cleanUsername,
          displayName: displayName.trim() || editing.displayName,
          role,
          tasks,
          staffId: staffId || null,
        });
        onSaved(`Akun ${cleanUsername} disimpan.`);
      } else {
        const { account, temporaryPassword } = await createAccount({
          username: cleanUsername,
          role,
          tasks,
          staffId: staffId || null,
          displayName: displayName.trim() || undefined,
        });
        onCreated(account.username, temporaryPassword);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
      setSubmitting(false);
    }
  }

  return (
    <ModalShell title={editing ? `Ubah akun ${editing.username}` : "Tambah akun"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-parang-text">Staf</span>
          <select value={staffId} onChange={(e) => pickStaff(e.target.value)} className="input h-12">
            <option value="">— Tidak terhubung ke staf —</option>
            {staffOptions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nickname} — {s.fullName} ({POSITION_LABELS[s.position]})
              </option>
            ))}
          </select>
          <span className="mt-1 block text-sm text-parang-subtle">
            Hubungkan ke staf supaya orang ini bisa absen dengan akunnya.
          </span>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-parang-text">Username</span>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="input h-12 font-mono"
            placeholder="contoh: einstein"
          />
          <span className="mt-1 block text-sm text-parang-subtle">
            Bebas dipilih. 3–30 karakter, tanpa spasi. Huruf besar/kecil dianggap sama.
          </span>
        </label>

        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-parang-text">Nama tampilan</span>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="input h-12" />
        </label>

        <fieldset>
          <legend className="mb-1.5 block text-sm font-semibold text-parang-text">Peran</legend>
          <div className="space-y-2">
            {(Object.keys(ROLE_LABELS) as AccountRole[]).map((r) => (
              <label
                key={r}
                className={`flex min-h-[56px] cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                  role === r ? "border-accent-primary bg-accent-primary/5" : "border-parang-outline"
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value={r}
                  checked={role === r}
                  onChange={() => setRole(r)}
                  className="mt-1 h-5 w-5"
                />
                <span>
                  <span className="block font-semibold text-parang-text">{ROLE_LABELS[r]}</span>
                  <span className="block text-sm text-parang-subtle">{ROLE_DESCRIPTIONS[r]}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <TaskPicker role={role} value={tasks} onChange={setTasks} />

        {!editing && (
          <p className="flex items-start gap-2 rounded-md bg-info-container px-3 py-2.5 text-sm text-parang-text">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            Password sementara dibuat otomatis dan ditampilkan sekali setelah disimpan. Orangnya wajib
            menggantinya saat pertama masuk.
          </p>
        )}

        {error && (
          <p role="alert" className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 pt-1 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-lg border border-parang-outline px-5 text-base font-medium text-parang-text hover:bg-gray-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="h-12 rounded-lg bg-accent-primary px-6 text-base font-semibold text-white hover:bg-accent-primaryDeep disabled:opacity-50"
          >
            {submitting ? "Menyimpan…" : editing ? "Simpan" : "Buat akun"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function TaskPicker({
  role,
  value,
  onChange,
}: {
  role: AccountRole;
  value: AccountTask[];
  onChange: (tasks: AccountTask[]) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 block text-sm font-semibold text-parang-text">Tugas di portal kerja</legend>
      <p className="mb-2 text-sm text-parang-subtle">
        {role === "OPS"
          ? "Dapat memilih lebih dari satu. Jika ada yang dipilih, akun ini hanya dapat membuka portal tugasnya dan absensi."
          : "Owner dan Admin dapat membuka semua portal. Pilihan ini hanya menandai petugas yang bertanggung jawab."}
      </p>
      <div className="space-y-2">
        {(Object.keys(TASK_LABELS) as AccountTask[]).map((task) => (
          <label
            key={task}
            className={`flex min-h-[56px] cursor-pointer items-start gap-3 rounded-lg border p-3 ${
              value.includes(task) ? "border-accent-primary bg-accent-primary/5" : "border-parang-outline"
            }`}
          >
            <input
              type="checkbox"
              checked={value.includes(task)}
              onChange={(e) => onChange(e.target.checked ? [...value, task] : value.filter((t) => t !== task))}
              className="mt-1 h-5 w-5"
            />
            <span>
              <span className="block font-semibold text-parang-text">{TASK_LABELS[task]}</span>
              <span className="block text-sm text-parang-subtle">{TASK_DESCRIPTIONS[task]}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TempPasswordModal({ username, password, onClose }: { username: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `Username: ${username}\nPassword sementara: ${password}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <ModalShell title="Password sementara" onClose={onClose}>
      <div className="space-y-4 px-5 py-5">
        <p className="text-sm text-parang-text">
          Berikan langsung ke orangnya (jangan di grup). Password ini <span className="font-semibold">hanya
          ditampilkan sekali</span> dan wajib diganti saat pertama masuk.
        </p>
        <div className="rounded-lg border-2 border-dashed border-parang-outline bg-gray-50 p-4 font-mono text-base">
          <p>
            <span className="text-parang-subtle">Username:</span> <span className="font-bold">{username}</span>
          </p>
          <p className="mt-1 break-all select-all">
            <span className="text-parang-subtle">Password:</span> <span className="font-bold">{password}</span>
          </p>
        </div>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={copy}
            className="flex h-12 items-center justify-center gap-2 rounded-lg border border-parang-outline px-5 text-base font-medium text-parang-text hover:bg-gray-50"
          >
            <Copy className="h-4 w-4" />
            {copied ? "Tersalin" : "Salin"}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-12 rounded-lg bg-accent-primary px-6 text-base font-semibold text-white hover:bg-accent-primaryDeep"
          >
            Sudah saya catat
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

function ConfirmModal({
  title,
  body,
  onCancel,
  onConfirm,
}: {
  title: string;
  body: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell title={title} onClose={onCancel}>
      <div className="space-y-4 px-5 py-5">
        <p className="text-base text-parang-text">{body}</p>
        {error && <p className="rounded-md bg-status-lowBg px-3 py-2 text-sm text-status-low">{error}</p>}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 rounded-lg border border-parang-outline px-5 text-base font-medium text-parang-text hover:bg-gray-50"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
              } catch (err) {
                setError(err instanceof Error ? err.message : "Gagal.");
                setBusy(false);
              }
            }}
            className="h-12 rounded-lg bg-[#1D1202] px-6 text-base font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Memproses…" : "Ya, lanjutkan"}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
