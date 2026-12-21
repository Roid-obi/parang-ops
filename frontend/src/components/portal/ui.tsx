import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useSubmit } from "../../hooks/usePortal";
import { formatQuantity, parseQuantity } from "../../utils/quantity";

/** Page frame shared by every portal: one narrow column, phone first. */
export function PortalPage({
  title,
  subtitle,
  onBack,
  children,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: React.ReactNode;
}) {
  return (
    <main className="page-main min-w-0 flex-1">
      <div className="mx-auto max-w-xl space-y-6 pb-10">
        <header className="border-b border-parang-divider pb-4">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="-ml-2 mb-1 inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-accent-primary hover:bg-accent-primary/5"
            >
              <ArrowLeft className="h-4 w-4" />
              Kembali
            </button>
          ) : (
            <p className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">Portal Kerja</p>
          )}
          <h1 className="mt-1 text-balance text-2xl font-bold tracking-tight text-parang-text">{title}</h1>
          {subtitle && <p className="mt-1 text-pretty text-base text-parang-muted">{subtitle}</p>}
        </header>
        {children}
      </div>
    </main>
  );
}

const BUTTON_STYLES = {
  primary: "bg-accent-primary text-white hover:bg-accent-primaryDeep",
  secondary: "border border-parang-outline bg-white text-parang-text hover:bg-gray-50",
  danger: "border border-parang-outline bg-white text-status-low hover:bg-status-lowBg",
} as const;

export function PortalButton({
  kind = "primary",
  className = "",
  ...props
}: { kind?: keyof typeof BUTTON_STYLES } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-lg px-5 text-base font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 motion-reduce:transition-none ${BUTTON_STYLES[kind]} ${className}`}
    />
  );
}

export function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-parang-subtle">{title}</h2>
        {count !== undefined && (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-parang-neutral">
            {count}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg border border-parang-divider bg-white p-4 shadow-sm">{children}</div>;
}

/** A card that opens something when pressed. */
export function CardButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg border border-parang-divider bg-white p-4 text-left shadow-sm transition-colors hover:border-parang-outline hover:bg-gray-50"
    >
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronRight className="h-5 w-5 shrink-0 text-parang-subtle" />
    </button>
  );
}

/** A list with nothing in it. */
export function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-parang-outline px-4 py-5 text-center text-sm text-parang-muted">
      {children}
    </p>
  );
}

export function LoadingNote() {
  return <p className="text-sm text-parang-muted">Memuat data…</p>;
}

const NOTE_STYLES = {
  error: { box: "bg-status-lowBg text-status-low", icon: AlertCircle },
  success: { box: "bg-status-instockBg text-status-instock", icon: CheckCircle2 },
  warning: { box: "bg-accent-warningBg text-amber-900", icon: AlertTriangle },
  info: { box: "bg-info-container text-accent-primaryDeep", icon: Info },
} as const;

function Note({
  kind,
  role,
  children,
  noteRef,
}: {
  kind: keyof typeof NOTE_STYLES;
  role?: string;
  children: React.ReactNode;
  noteRef?: React.Ref<HTMLDivElement>;
}) {
  const { box, icon: Icon } = NOTE_STYLES[kind];
  return (
    <div ref={noteRef} role={role} className={`flex gap-3 rounded-lg px-4 py-3 text-base ${box}`}>
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Scrolled to when it appears: on a phone the button that caused it can be
 * far below. */
export function ErrorNote({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [children]);
  return (
    <Note kind="error" role="alert" noteRef={ref}>
      {children}
    </Note>
  );
}

export function SuccessNote({ children }: { children: React.ReactNode }) {
  return (
    <Note kind="success" role="status">
      {children}
    </Note>
  );
}

export function WarningNote({ children }: { children: React.ReactNode }) {
  return <Note kind="warning">{children}</Note>;
}

export function InfoNote({ children }: { children: React.ReactNode }) {
  return <Note kind="info">{children}</Note>;
}

/** Label on the left, value on the right: who did what, and when. */
export function DetailList({
  rows,
}: {
  rows: ({ label: string; value: React.ReactNode; bad?: boolean } | false | "" | null | undefined)[];
}) {
  return (
    <dl className="divide-y divide-parang-divider border-t border-parang-divider text-sm">
      {rows.map(
        (row) =>
          row && (
            <div key={row.label} className="flex justify-between gap-4 py-2">
              <dt className="shrink-0 text-parang-muted">{row.label}</dt>
              <dd className={`min-w-0 text-right ${row.bad ? "text-status-low" : "text-parang-text"}`}>{row.value}</dd>
            </div>
          )
      )}
    </dl>
  );
}

/** "Bima · 21 Des · 2 barang": the facts under a card title. */
export const joinFacts = (...facts: (string | false | null | undefined)[]) => facts.filter(Boolean).join(" · ");

const PILL_STYLES = {
  neutral: "bg-gray-100 text-parang-neutral",
  info: "bg-info-container text-accent-primaryDeep",
  good: "bg-status-instockBg text-status-instock",
  warning: "bg-accent-warningBg text-amber-900",
  bad: "bg-status-lowBg text-status-low",
} as const;

export function Pill({ kind, children }: { kind: keyof typeof PILL_STYLES; children: React.ReactNode }) {
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-sm font-medium ${PILL_STYLES[kind]}`}>
      {children}
    </span>
  );
}

const CONTROL = "input min-h-[52px] bg-white text-base";

/** Amount field with its unit. The text stays as typed; callers read it
 * with parseQuantity. */
export function QuantityField({
  label,
  hint,
  unit,
  value,
  onChange,
}: {
  label: string;
  hint?: React.ReactNode;
  unit: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const quantity = parseQuantity(value);
  const isUnreadable = value.trim() !== "" && Number.isNaN(quantity);
  // Shows how "1.500" was read before it is saved.
  const readBack = quantity >= 1000 ? `Terbaca ${formatQuantity(quantity)} ${unit}` : null;
  return (
    <div>
      <label htmlFor={id} className="block text-base font-medium text-parang-text">
        {label}
      </label>
      {hint && <p className="text-sm text-parang-muted">{hint}</p>}
      <div className="relative mt-1.5">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={isUnreadable}
          className={`${CONTROL} pr-24 tabular-nums`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-base text-parang-muted">
          {unit}
        </span>
      </div>
      {isUnreadable ? (
        <p className="mt-1 text-sm text-status-low">Masukkan angka, misalnya 1,5.</p>
      ) : (
        readBack && <p className="mt-1 text-sm text-parang-muted">{readBack}</p>
      )}
    </div>
  );
}

export function TextField({
  label,
  hint,
  value,
  onChange,
  multiline = false,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  const id = useId();
  const props = {
    id,
    value,
    maxLength: multiline ? 300 : 100,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    className: `${CONTROL} mt-1.5 ${multiline ? "py-3" : ""}`,
  };
  return (
    <div>
      <label htmlFor={id} className="block text-base font-medium text-parang-text">
        {label}
      </label>
      {hint && <p className="text-sm text-parang-muted">{hint}</p>}
      {multiline ? <textarea rows={2} {...props} /> : <input type="text" {...props} />}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-base font-medium text-parang-text">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={`${CONTROL} mt-1.5`}>
        {children}
      </select>
    </div>
  );
}

/** Cancelling always asks why; the record stays. */
export function CancelWithReason({
  label,
  warning,
  onCancel,
}: {
  label: string;
  warning: string;
  onCancel: (reason: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const { saving, error, submit } = useSubmit();

  if (!open) {
    return (
      <PortalButton kind="danger" onClick={() => setOpen(true)}>
        {label}
      </PortalButton>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-parang-outline bg-white p-4">
      <p className="text-base text-parang-text">{warning}</p>
      <TextField label="Alasan pembatalan" value={reason} onChange={setReason} multiline />
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="grid grid-cols-2 gap-3">
        <PortalButton kind="secondary" onClick={() => setOpen(false)}>
          Kembali
        </PortalButton>
        <PortalButton kind="danger" disabled={saving} onClick={() => submit(() => onCancel(reason))}>
          {saving ? "Membatalkan…" : "Batalkan"}
        </PortalButton>
      </div>
    </div>
  );
}

const TIME = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
const DAY = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });

/** "14.05" today, "19 Des 14.05" before that. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  const day = DAY.format(date);
  return day === DAY.format(new Date()) ? TIME.format(date) : `${day} ${TIME.format(date)}`;
}

export const formatDay = (iso: string) => DAY.format(new Date(iso));
