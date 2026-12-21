import { useState } from "react";
import { fetchReceipt } from "../../api/portal";
import { Intake, IntakeItem } from "../../types/portal";
import { PAYMENT_METHOD_LABELS } from "../../types/purchase";
import { formatQuantity, formatRupiah } from "../../utils/quantity";
import { DetailList, formatDay, formatWhen, joinFacts, Pill } from "./ui";

export const isShort = (item: IntakeItem) => item.receivedQty !== null && item.receivedQty !== item.quantity;

export function IntakeStatus({ intake }: { intake: Intake }) {
  if (intake.status === "CANCELLED") return <Pill kind="neutral">Dibatalkan</Pill>;
  if (intake.status === "WAITING") return <Pill kind="info">Menunggu diterima</Pill>;
  return intake.items.some(isShort) ? (
    <Pill kind="warning">Diterima dengan selisih</Pill>
  ) : (
    <Pill kind="good">Diterima</Pill>
  );
}

export function IntakeSummary({ intake }: { intake: Intake }) {
  return (
    <>
      <span className="block text-base font-semibold text-parang-text">{intake.supplier}</span>
      <span className="mb-2 mt-0.5 block text-sm text-parang-muted">
        {joinFacts(
          intake.purchasedBy,
          formatDay(intake.purchasedAt),
          `${intake.items.length} barang`,
          intake.totalPrice !== null && formatRupiah(intake.totalPrice)
        )}
      </span>
      <IntakeStatus intake={intake} />
    </>
  );
}

export function IntakeDetails({ intake }: { intake: Intake }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  async function showPhoto() {
    try {
      setPhoto(await fetchReceipt(intake.id));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Foto nota tidak dapat dibuka.");
    }
  }

  return (
    <div className="space-y-3 text-base">
      <ul className="divide-y divide-parang-divider">
        {intake.items.map((item) => (
          <li key={item.id} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-parang-text">{item.name}</span>
              <span className="shrink-0 tabular-nums text-parang-text">
                {formatQuantity(item.quantity)} {item.buyUnit}
              </span>
            </div>
            {item.lineTotal !== null && (
              <p className="text-sm tabular-nums text-parang-muted">{formatRupiah(item.lineTotal)}</p>
            )}
            {isShort(item) && (
              <p className="text-sm text-status-low">
                {joinFacts(`Diterima ${formatQuantity(item.receivedQty!)} ${item.buyUnit}`, item.note)}
              </p>
            )}
          </li>
        ))}
      </ul>
      <DetailList
        rows={[
          intake.totalPrice !== null && { label: "Total nota", value: formatRupiah(intake.totalPrice) },
          intake.totalPrice !== null && { label: "Cara bayar", value: PAYMENT_METHOD_LABELS[intake.paymentMethod] },
          intake.invoiceNo && { label: "No. nota", value: intake.invoiceNo },
          { label: "Dicatat", value: joinFacts(intake.purchasedBy, formatWhen(intake.createdAt)) },
          intake.receivedAt && { label: "Diterima", value: joinFacts(intake.receivedBy, formatWhen(intake.receivedAt)) },
          intake.checkedAt && { label: "Diperiksa", value: joinFacts(intake.checkedBy, formatWhen(intake.checkedAt)) },
          intake.cancelledAt && {
            label: "Dibatalkan",
            value: joinFacts(intake.cancelledBy, formatWhen(intake.cancelledAt)),
            bad: true,
          },
          intake.cancelledAt && { label: "Alasan pembatalan", value: intake.cancelReason, bad: true },
        ]}
      />
      {intake.hasReceipt && intake.totalPrice !== null && !photo && (
        <button
          type="button"
          onClick={showPhoto}
          className="min-h-[48px] text-base font-medium text-accent-primary hover:underline"
        >
          Lihat foto nota
        </button>
      )}
      {photo && <img src={photo} alt="Foto nota" className="w-full rounded-lg border border-parang-divider" />}
      {photoError && <p className="text-sm text-status-low">{photoError}</p>}
    </div>
  );
}
