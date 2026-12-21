import { useState } from "react";
import { fetchIntakes, receiveIntake } from "../../api/portal";
import { IntakeDetails, IntakeSummary } from "../../components/portal/IntakeDetails";
import {
  Card,
  CardButton,
  EmptyNote,
  ErrorNote,
  PortalButton,
  PortalPage,
  QuantityField,
  Section,
  SuccessNote,
  TextField,
  LoadingNote,
  WarningNote,
} from "../../components/portal/ui";
import { useAuth } from "../../context/AuthContext";
import { usePortalData, useSubmit, useSubScreen } from "../../hooks/usePortal";
import { Intake } from "../../types/portal";
import { formatQuantity, parseQuantity } from "../../utils/quantity";

export default function ReceivingPortal() {
  const { user } = useAuth();
  const { data: intakes, error, reload } = usePortalData(() => fetchIntakes("all"));
  const { screen: intake, open, close } = useSubScreen<Intake>();
  const [notice, setNotice] = useState<string | null>(null);

  if (intake) {
    const isOwnPurchase = intake.purchasedById === user?.accountId && user.role !== "OWNER";
    return (
      <PortalPage title={intake.supplier} subtitle={`Dibeli oleh ${intake.purchasedBy}`} onBack={close}>
        {intake.status === "WAITING" && !isOwnPurchase ? (
          <ReceiveForm
            intake={intake}
            onSaved={() => {
              setNotice(`Barang dari ${intake.supplier} berhasil diterima. Stok telah diperbarui.`);
              close();
              void reload();
            }}
          />
        ) : (
          <>
            {intake.status === "WAITING" && (
              <WarningNote>
                Pembelian ini Anda catat sendiri, sehingga penerimaan harus dilakukan oleh petugas lain.
              </WarningNote>
            )}
            <Card>
              <IntakeDetails intake={intake} />
            </Card>
          </>
        )}
      </PortalPage>
    );
  }

  const waiting = intakes?.filter((i) => i.status === "WAITING") ?? [];
  const past = intakes?.filter((i) => i.status !== "WAITING") ?? [];
  return (
    <PortalPage title="Penerimaan Barang" subtitle="Stok bertambah setelah barang dihitung dan diterima.">
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {!intakes ? (
        !error && <LoadingNote />
      ) : (
        <>
          <Section title="Menunggu penerimaan" count={waiting.length}>
            {waiting.length === 0 && <EmptyNote>Tidak ada barang yang menunggu penerimaan.</EmptyNote>}
            {waiting.map((item) => (
              <CardButton key={item.id} onClick={() => open(item)}>
                <IntakeSummary intake={item} />
              </CardButton>
            ))}
          </Section>
          {past.length > 0 && (
            <Section title="14 hari terakhir" count={past.length}>
              {past.map((item) => (
                <CardButton key={item.id} onClick={() => open(item)}>
                  <IntakeSummary intake={item} />
                </CardButton>
              ))}
            </Section>
          )}
        </>
      )}
    </PortalPage>
  );
}

function ReceiveForm({ intake, onSaved }: { intake: Intake; onSaved: () => void }) {
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const { saving, error, submit } = useSubmit();

  const save = () =>
    submit(async () => {
      const lines = intake.items.map((item) => {
        const receivedQty = parseQuantity(counts[item.id] ?? "");
        if (Number.isNaN(receivedQty)) throw new Error(`Isi jumlah ${item.name} yang diterima. Isi 0 jika tidak datang.`);
        return { itemId: item.id, receivedQty, note: notes[item.id] ?? "" };
      });
      await receiveIntake(intake.id, lines);
      onSaved();
    });

  return (
    <div className="space-y-4">
      {intake.items.map((item) => {
        const count = parseQuantity(counts[item.id] ?? "");
        const isDifferent = !Number.isNaN(count) && count !== item.quantity;
        const size =
          item.buyUnitSize > 1 ? ` (@ ${formatQuantity(item.buyUnitSize)} ${item.unit})` : "";
        return (
          <div key={item.id} className="space-y-4 rounded-lg border border-parang-divider bg-white p-4">
            <QuantityField
              label={item.name}
              hint={`Tercatat di nota: ${formatQuantity(item.quantity)} ${item.buyUnit}${size}.`}
              unit={item.buyUnit}
              value={counts[item.id] ?? ""}
              onChange={(value) => setCounts((prev) => ({ ...prev, [item.id]: value }))}
            />
            {isDifferent && (
              <TextField
                label="Alasan selisih"
                hint="Contoh: 1 karton bocor dan dikembalikan."
                value={notes[item.id] ?? ""}
                onChange={(value) => setNotes((prev) => ({ ...prev, [item.id]: value }))}
                multiline
              />
            )}
          </div>
        );
      })}
      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={saving} onClick={save}>
        {saving ? "Menyimpan…" : "Terima dan masukkan ke stok"}
      </PortalButton>
    </div>
  );
}
