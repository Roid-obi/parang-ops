import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { startJob } from "../../api/portal";
import { useSubmit } from "../../hooks/usePortal";
import { JobType, Recipe, RecipeLine } from "../../types/portal";
import { formatQuantity, parseQuantity } from "../../utils/quantity";
import { SOURCE_LABELS } from "./JobDetails";
import { ErrorNote, PortalButton, QuantityField, Section, joinFacts } from "./ui";

const STEP: Record<JobType, number> = { PREP: 0.5, REPACK: 1 };
const FIRST_AMOUNT: Record<JobType, number> = { PREP: 1, REPACK: 10 };

/** Packs are taken whole, so half a recipe still needs a full one. */
function standardAmount(line: RecipeLine, planned: number): number {
  const amount = line.quantity * planned;
  return line.sourceType === "REPACKED" ? Math.ceil(amount) : amount;
}

export default function StartJobForm({
  type,
  recipe,
  onStarted,
}: {
  type: JobType;
  recipe: Recipe;
  onStarted: () => void;
}) {
  const [plannedText, setPlannedText] = useState(String(FIRST_AMOUNT[type]));
  /** Only amounts the person changed; the rest follow the recipe. */
  const [changed, setChanged] = useState<Record<string, string>>({});
  const { saving, error, submit } = useSubmit();

  const planned = parseQuantity(plannedText);
  const isPlanned = planned > 0;

  function changePlanned(text: string) {
    setPlannedText(text);
    setChanged({});
  }

  const amountText = (line: RecipeLine) =>
    changed[line.sourceId] ?? (isPlanned ? formatQuantity(standardAmount(line, planned)) : "");

  const save = () =>
    submit(async (clientKey) => {
      if (!isPlanned) throw new Error("Isi jumlah yang akan dibuat.");
      const taken: Record<string, number> = {};
      for (const line of recipe.lines) {
        const typed = changed[line.sourceId];
        const amount = typed === undefined ? standardAmount(line, planned) : parseQuantity(typed);
        if (Number.isNaN(amount)) throw new Error(`Isi jumlah ${line.name} yang diambil. Isi 0 jika tidak digunakan.`);
        taken[line.sourceId] = amount;
      }
      await startJob({ clientKey, type, recipeId: recipe.id, plannedQty: planned, taken });
      onStarted();
    });

  return (
    <div className="space-y-6">
      <div className="flex items-end gap-3">
        <StepButton
          label="Kurangi"
          disabled={!isPlanned || planned <= STEP[type]}
          onClick={() => changePlanned(formatQuantity(planned - STEP[type]))}
        >
          <Minus className="h-5 w-5" />
        </StepButton>
        <div className="flex-1">
          <QuantityField
            label="Jumlah yang akan dibuat"
            unit={type === "PREP" ? "resep" : "bungkus"}
            value={plannedText}
            onChange={changePlanned}
          />
        </div>
        <StepButton
          label="Tambah"
          disabled={!isPlanned}
          onClick={() => changePlanned(formatQuantity(planned + STEP[type]))}
        >
          <Plus className="h-5 w-5" />
        </StepButton>
      </div>
      {type === "PREP" && isPlanned && (
        <p className="text-base text-parang-text">
          Target hasil {formatQuantity(recipe.outputQty * planned)} {recipe.outputUnit}.
        </p>
      )}

      <Section title="Bahan yang digunakan">
        <p className="text-base text-parang-muted">
          Terisi otomatis sesuai resep. Ubah jika jumlah yang diambil berbeda.
        </p>
        {recipe.lines.map((line) => (
          <MaterialField
            key={line.sourceId}
            line={line}
            value={amountText(line)}
            onChange={(value) => setChanged((prev) => ({ ...prev, [line.sourceId]: value }))}
          />
        ))}
      </Section>

      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={saving} onClick={save}>
        {saving ? "Menyimpan…" : "Mulai dan ambil bahan"}
      </PortalButton>
    </div>
  );
}

function MaterialField({
  line,
  value,
  onChange,
}: {
  line: RecipeLine;
  value: string;
  onChange: (value: string) => void;
}) {
  const isShort = parseQuantity(value) > line.stock;
  return (
    <div>
      <QuantityField
        label={line.name}
        hint={joinFacts(
          `Sumber: ${SOURCE_LABELS[line.sourceType]}`,
          `Tersedia ${formatQuantity(line.stock)} ${line.unit}`,
          line.unitHint
        )}
        unit={line.unit}
        value={value}
        onChange={onChange}
      />
      {isShort && (
        <p className="mt-1 text-sm text-status-low">
          {line.sourceType === "REPACKED"
            ? "Stok tercatat tidak mencukupi. Hubungi tim repack."
            : "Stok tercatat tidak mencukupi. Hubungi TL."}
        </p>
      )}
    </div>
  );
}

function StepButton({
  label,
  ...props
}: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-lg border border-parang-outline bg-white text-parang-text hover:bg-gray-50 disabled:opacity-40"
    />
  );
}
