import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { cancelIntake, createIntake, fetchIntakes, fetchPurchaseOptions } from "../../api/portal";
import CurrencyInput from "../../components/CurrencyInput";
import { IntakeDetails, IntakeSummary } from "../../components/portal/IntakeDetails";
import {
  CancelWithReason,
  Card,
  CardButton,
  EmptyNote,
  ErrorNote,
  PortalButton,
  PortalPage,
  QuantityField,
  Section,
  SelectField,
  SuccessNote,
  TextField,
  LoadingNote,
} from "../../components/portal/ui";
import PaymentMethodPicker from "../../components/purchases/PaymentMethodPicker";
import ReceiptPhotoField from "../../components/purchases/ReceiptPhotoField";
import { usePageActive } from "../../context/PageActivityContext";
import { usePortalData, useSubmit, useSubScreen } from "../../hooks/usePortal";
import { BuyableItem, Intake, PurchaseOptions } from "../../types/portal";
import { PurchasePaymentMethod } from "../../types/purchase";
import { PurchasePrefill, takePurchasePrefill } from "../../utils/purchasePrefill";
import { formatQuantity, formatRupiah, parseQuantity } from "../../utils/quantity";

type Screen = { kind: "new"; prefill: PurchasePrefill | null } | { kind: "view"; intake: Intake };

export default function PurchasingPortal() {
  const { data, error, reload } = usePortalData(async () => {
    const [options, intakes] = await Promise.all([fetchPurchaseOptions(), fetchIntakes("mine")]);
    return { options, intakes };
  });
  const { screen, open, close } = useSubScreen<Screen>();
  const [notice, setNotice] = useState<string | null>(null);
  const active = usePageActive();

  useEffect(() => {
    if (!active) return;
    const prefill = takePurchasePrefill();
    if (prefill) open({ kind: "new", prefill });
  }, [active, open]);

  async function finish(message: string) {
    setNotice(message);
    close();
    await reload();
  }

  if (screen?.kind === "new" && data) {
    return (
      <PortalPage title="Catat Pembelian" onBack={close}>
        <IntakeForm
          options={data.options}
          prefill={screen.prefill}
          onSaved={(intake) => finish(`Pembelian dari ${intake.supplier} berhasil dicatat. Stok akan bertambah setelah barang diterima.`)}
        />
      </PortalPage>
    );
  }
  if (screen?.kind === "view") {
    const { intake } = screen;
    return (
      <PortalPage title={intake.supplier} onBack={close}>
        <Card>
          <IntakeDetails intake={intake} />
        </Card>
        {intake.status === "WAITING" && (
          <CancelWithReason
            label="Batalkan pembelian"
            warning="Catatan tetap tersimpan dengan status dibatalkan. Stok tidak berubah."
            onCancel={async (reason) => {
              await cancelIntake(intake.id, reason);
              await finish(`Belanja ${intake.supplier} dibatalkan.`);
            }}
          />
        )}
      </PortalPage>
    );
  }

  const low = data?.options.ingredients.filter((item) => item.isLow) ?? [];
  const waiting = data?.intakes.filter((i) => i.status === "WAITING") ?? [];
  const past = data?.intakes.filter((i) => i.status !== "WAITING") ?? [];
  return (
    <PortalPage title="Pembelian" subtitle="Catat nota segera setelah selesai berbelanja.">
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={!data} onClick={() => open({ kind: "new", prefill: null })}>
        <Plus className="h-5 w-5" />
        Catat pembelian
      </PortalButton>
      {!data ? (
        !error && <LoadingNote />
      ) : (
        <>
          {low.length > 0 && (
            <Section title="Stok menipis" count={low.length}>
              <Card>
                <ul className="divide-y divide-parang-divider">
                  {low.map((item) => (
                    <li key={item.id} className="flex items-baseline justify-between gap-3 py-2 text-base">
                      <span className="text-parang-text">{item.name}</span>
                      <span className="shrink-0 tabular-nums text-parang-muted">Sisa {stockText(item)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </Section>
          )}
          <Section title="Menunggu diterima" count={waiting.length}>
            {waiting.length === 0 && <EmptyNote>Semua pembelian telah diterima.</EmptyNote>}
            {waiting.map((intake) => (
              <CardButton key={intake.id} onClick={() => open({ kind: "view", intake })}>
                <IntakeSummary intake={intake} />
              </CardButton>
            ))}
          </Section>
          {past.length > 0 && (
            <Section title="14 hari terakhir" count={past.length}>
              {past.map((intake) => (
                <CardButton key={intake.id} onClick={() => open({ kind: "view", intake })}>
                  <IntakeSummary intake={intake} />
                </CardButton>
              ))}
            </Section>
          )}
        </>
      )}
    </PortalPage>
  );
}

function stockText({ stock, unit, buyUnit, buyUnitSize }: BuyableItem): string {
  return buyUnitSize > 1 && stock >= buyUnitSize
    ? `${formatQuantity(Math.floor((stock / buyUnitSize) * 10) / 10)} ${buyUnit}`
    : `${formatQuantity(stock)} ${unit}`;
}

interface Line {
  rawIngredientId: string;
  quantity: string;
  lineTotal: string;
}

const emptyLine = (rawIngredientId = ""): Line => ({ rawIngredientId, quantity: "", lineTotal: "" });
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

function IntakeForm({
  options,
  prefill,
  onSaved,
}: {
  options: PurchaseOptions;
  prefill: PurchasePrefill | null;
  onSaved: (intake: Intake) => void;
}) {
  const [supplierId, setSupplierId] = useState(prefill?.supplierId ?? "");
  const [purchasedAt, setPurchasedAt] = useState(today);
  const [lines, setLines] = useState<Line[]>(() => prefill?.rawIngredientIds.map(emptyLine) ?? [emptyLine()]);
  const [paymentMethod, setPaymentMethod] = useState<PurchasePaymentMethod | "">("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [receiptPhoto, setReceiptPhoto] = useState("");
  const { saving, error, submit } = useSubmit();

  const supplier = options.suppliers.find((s) => s.id === supplierId);
  const total = lines.reduce((sum, line) => sum + Number(line.lineTotal), 0);

  function updateLine(index: number, patch: Partial<Line>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  const save = () =>
    submit(async (clientKey) => {
      const items = lines.map((line) => {
        const item = options.ingredients.find((i) => i.id === line.rawIngredientId);
        if (!item) throw new Error("Ada barang yang belum dipilih.");
        const quantity = parseQuantity(line.quantity);
        if (!(quantity > 0)) throw new Error(`Isi jumlah ${item.name}.`);
        if (line.lineTotal === "") throw new Error(`Isi total harga ${item.name}.`);
        return { rawIngredientId: item.id, quantity, lineTotal: Number(line.lineTotal) };
      });
      onSaved(
        await createIntake({ clientKey, supplierId, purchasedAt, paymentMethod, invoiceNo, receiptPhoto, items })
      );
    });

  return (
    <div className="space-y-5">
      <SelectField label="Supplier" value={supplierId} onChange={setSupplierId}>
        <option value="">Pilih supplier</option>
        {options.suppliers.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SelectField>

      <Section title="Daftar barang">
        {lines.map((line, index) => (
          <LineFields
            key={index}
            line={line}
            items={options.ingredients}
            supplierItemIds={supplier?.ingredientIds ?? []}
            onChange={(patch) => updateLine(index, patch)}
            onRemove={lines.length > 1 ? () => setLines((prev) => prev.filter((_, i) => i !== index)) : undefined}
          />
        ))}
        <PortalButton kind="secondary" onClick={() => setLines((prev) => [...prev, emptyLine()])}>
          <Plus className="h-5 w-5" />
          Tambah barang
        </PortalButton>
      </Section>

      <p className="flex items-baseline justify-between border-y border-parang-divider py-3 text-base text-parang-text">
        Total nota
        <span className="text-xl font-bold tabular-nums">{formatRupiah(total)}</span>
      </p>

      <PaymentMethodPicker value={paymentMethod} onChange={setPaymentMethod} />
      <ReceiptPhotoField value={receiptPhoto} onChange={setReceiptPhoto} required />
      <TextField label="No. nota" hint="Opsional." value={invoiceNo} onChange={setInvoiceNo} />
      <div>
        <label htmlFor="buy-date" className="block text-base font-medium text-parang-text">
          Tanggal pembelian
        </label>
        <input
          id="buy-date"
          type="date"
          value={purchasedAt}
          max={today()}
          onChange={(e) => setPurchasedAt(e.target.value)}
          className="input mt-1.5 min-h-[52px] bg-white text-base"
        />
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={saving} onClick={save}>
        {saving ? "Menyimpan…" : "Simpan pembelian"}
      </PortalButton>
    </div>
  );
}

function LineFields({
  line,
  items,
  supplierItemIds,
  onChange,
  onRemove,
}: {
  line: Line;
  items: BuyableItem[];
  supplierItemIds: string[];
  onChange: (patch: Partial<Line>) => void;
  onRemove?: () => void;
}) {
  const item = items.find((i) => i.id === line.rawIngredientId);
  const fromSupplier = items.filter((i) => supplierItemIds.includes(i.id));
  const others = items.filter((i) => !supplierItemIds.includes(i.id));
  const option = ({ id, name, isLow }: BuyableItem) => (
    <option key={id} value={id}>
      {name}
      {isLow && " (menipis)"}
    </option>
  );
  return (
    <div className="space-y-4 rounded-lg border border-parang-divider bg-white p-4">
      <SelectField
        label="Barang"
        value={line.rawIngredientId}
        onChange={(rawIngredientId) => onChange({ rawIngredientId })}
      >
        <option value="">Pilih barang</option>
        {fromSupplier.length > 0 ? (
          <>
            <optgroup label="Sering dibeli dari supplier ini">{fromSupplier.map(option)}</optgroup>
            <optgroup label="Barang lain">{others.map(option)}</optgroup>
          </>
        ) : (
          others.map(option)
        )}
      </SelectField>
      <QuantityField
        label="Jumlah"
        hint={
          item && item.buyUnitSize > 1
            ? `1 ${item.buyUnit} = ${formatQuantity(item.buyUnitSize)} ${item.unit}`
            : undefined
        }
        unit={item?.buyUnit ?? ""}
        value={line.quantity}
        onChange={(quantity) => onChange({ quantity })}
      />
      <label className="block">
        <span className="mb-1.5 block text-base font-medium text-parang-text">Total harga</span>
        <CurrencyInput
          value={line.lineTotal}
          onChange={(lineTotal) => onChange({ lineTotal })}
          className="min-h-[52px] bg-white !text-base"
        />
      </label>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="-mx-2 inline-flex min-h-[48px] items-center gap-2 px-2 text-base font-medium text-status-low"
        >
          <Trash2 className="h-4 w-4" />
          Hapus baris
        </button>
      )}
    </div>
  );
}
