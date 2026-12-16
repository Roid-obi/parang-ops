interface CardProps {
  title: string;
  /** One line under the title, e.g. which date the figures are for. */
  note?: string;
  id?: string;
  children: React.ReactNode;
}

export function Card({ title, note, id, children }: CardProps) {
  return (
    <section
      id={id}
      className="min-w-0 scroll-mt-20 rounded-lg border border-parang-outline/30 bg-white p-4 shadow-sm sm:p-5"
    >
      <h2 className="text-[15px] font-semibold text-parang-text">{title}</h2>
      {note && <p className="mt-0.5 text-xs text-parang-subtle">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function BigNumber({ children }: { children: React.ReactNode }) {
  return (
    <p className="break-words font-mono text-2xl font-bold text-parang-text">{children}</p>
  );
}

interface DetailRowProps {
  label: string;
  value: string;
  /** Needs the owner's attention. */
  alert?: boolean;
}

export function DetailRow({ label, value, alert = false }: DetailRowProps) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-parang-subtle">{label}</dt>
      <dd
        className={`text-right font-mono font-medium ${
          alert ? "text-status-low" : "text-parang-text"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/** A card whose data doesn't exist yet: says what it waits for, never 0. */
export function PendingCard({
  title,
  question,
  waitingFor,
}: {
  title: string;
  question: string;
  waitingFor: string;
}) {
  return (
    <section className="rounded-lg border border-dashed border-parang-outline bg-white/60 p-4 sm:p-5">
      <h2 className="text-[15px] font-semibold text-parang-text">{title}</h2>
      <p className="mt-0.5 text-xs text-parang-subtle">{question}</p>
      <p className="mt-3 text-sm font-medium text-parang-muted">[{waitingFor}]</p>
    </section>
  );
}
