/** Null = recorded before payment status existed. */
export default function PaymentStatusBadge({ isPaid }: { isPaid: boolean | null }) {
  const [label, tone] =
    isPaid === null
      ? ["Belum dicatat", "bg-gray-100 text-parang-subtle"]
      : isPaid
        ? ["Lunas", "bg-green-50 text-green-700"]
        : ["Belum lunas", "bg-red-50 text-red-700"];
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      {label}
    </span>
  );
}
