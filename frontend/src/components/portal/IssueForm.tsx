import { useState } from "react";
import { reportIssue } from "../../api/portal";
import { useSubmit } from "../../hooks/usePortal";
import { Job } from "../../types/portal";
import { formatQuantity, parseQuantity } from "../../utils/quantity";
import { ErrorNote, PortalButton, QuantityField, SelectField, TextField } from "./ui";

const REASONS = [
  { value: "SPILLED", label: "Tumpah" },
  { value: "SPOILED", label: "Busuk / basi" },
  { value: "EXPIRED", label: "Kedaluwarsa" },
  { value: "OTHER", label: "Lainnya" },
] as const;

const NOTHING_LOST = "none";

export default function IssueForm({ job, onSaved }: { job: Job; onSaved: (job: Job) => void }) {
  const [wasteReason, setWasteReason] = useState("");
  const [inputId, setInputId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const { saving, error, submit } = useSubmit();
  const input = job.inputs.find((i) => i.id === inputId);

  const save = () =>
    submit(async (clientKey) => {
      if (!wasteReason) throw new Error("Pilih jenis kendala.");
      if (!inputId) throw new Error("Pilih bahan yang terbuang.");
      const amount = input ? parseQuantity(quantity) : 0;
      if (Number.isNaN(amount)) throw new Error("Isi jumlah bahan yang terbuang. Angka perkiraan dapat digunakan.");
      onSaved(await reportIssue(job.id, { clientKey, inputId: input?.id ?? "", quantity: amount, wasteReason, note }));
    });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3" role="group" aria-label="Masalah">
        {REASONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={wasteReason === value}
            onClick={() => setWasteReason(value)}
            className={`min-h-[56px] rounded-lg border px-3 text-base font-medium ${
              wasteReason === value
                ? "border-accent-primary bg-accent-primary text-white"
                : "border-parang-outline bg-white text-parang-text hover:bg-gray-50"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <SelectField label="Bahan yang terbuang" value={inputId} onChange={setInputId}>
        <option value="">Pilih bahan</option>
        {job.inputs
          .filter((i) => i.takenQty > 0)
          .map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        <option value={NOTHING_LOST}>Tidak ada bahan terbuang</option>
      </SelectField>
      {input && (
        <QuantityField
          label="Jumlah terbuang (perkiraan)"
          hint={[`Diambil: ${formatQuantity(input.takenQty)} ${input.unit}`, input.unitHint]
            .filter(Boolean)
            .join(". ")}
          unit={input.unit}
          value={quantity}
          onChange={setQuantity}
        />
      )}
      <TextField
        label="Keterangan"
        hint="Jelaskan secara singkat. Laporan ini digunakan untuk perbaikan proses kerja, bukan untuk mencari kesalahan perorangan."
        value={note}
        onChange={setNote}
        multiline
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={saving} onClick={save}>
        {saving ? "Menyimpan…" : "Simpan laporan"}
      </PortalButton>
    </div>
  );
}
