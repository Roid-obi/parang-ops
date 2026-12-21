import { Job, JobInput, JobIssue, RecipeLine } from "../../types/portal";
import { formatQuantity } from "../../utils/quantity";
import { DetailList, formatWhen, joinFacts, Pill, WarningNote } from "./ui";

export const SOURCE_LABELS: Record<RecipeLine["sourceType"], string> = {
  RAW: "stok mentah",
  REPACKED: "hasil repack",
  PREP: "hasil prep",
};

export function plannedText(job: Pick<Job, "type" | "plannedQty" | "standardOutput" | "outputUnit">): string {
  const output = `${formatQuantity(job.standardOutput)} ${job.outputUnit}`;
  return job.type === "REPACK" ? output : `${formatQuantity(job.plannedQty)} resep (${output})`;
}

/** `compact` drops the amount, for tables that show it in its own column. */
export function JobStatus({ job, compact = false }: { job: Job; compact?: boolean }) {
  if (job.status === "CANCELLED") return <Pill kind="neutral">Dibatalkan</Pill>;
  if (job.status === "IN_PROGRESS") return <Pill kind="info">Dalam proses</Pill>;
  const findings = job.flags.length > 0;
  return (
    <Pill kind={findings ? "warning" : "good"}>
      {compact
        ? findings
          ? "Ada temuan"
          : "Selesai"
        : `Hasil ${formatQuantity(job.actualOutput ?? 0)} ${job.outputUnit}`}
    </Pill>
  );
}

export function JobSummary({ job }: { job: Job }) {
  return (
    <>
      <span className="block text-base font-semibold text-parang-text">{job.name}</span>
      <span className="mb-2 mt-0.5 block text-sm text-parang-muted">
        {joinFacts(job.operatorName, plannedText(job), `Mulai ${formatWhen(job.startedAt)}`)}
      </span>
      <JobStatus job={job} />
    </>
  );
}

function issueText(issue: JobIssue, inputs: JobInput[]): string {
  const input = inputs.find((i) => i.id === issue.inputId);
  const amount = input ? ` ${formatQuantity(issue.quantity)} ${input.unit} ${input.name}` : "";
  return `${issue.label}${amount}${issue.note ? `: ${issue.note}` : ""}`;
}

/** Same allowance the server uses before a repack difference becomes a finding. */
const REPACK_TOLERANCE = 0.02;

/**
 * For the person checking a finished repack: what should have been left of each
 * material for the packs made, next to what the operator weighed or counted.
 * Operators never see this, so they count instead of copying a number.
 */
function LeftoverCheck({ job, input }: { job: Job; input: JobInput }) {
  const packs = job.actualOutput ?? 0;
  if (job.type !== "REPACK" || job.status !== "DONE" || packs <= 0 || job.plannedQty <= 0) return null;
  const lost = job.issues.filter((issue) => issue.inputId === input.id).reduce((sum, issue) => sum + issue.quantity, 0);
  const used = (input.standardQty / job.plannedQty) * packs;
  const expected = Math.max(0, input.takenQty - lost - used);
  const difference = input.returnedQty - expected;
  const off = Math.abs(difference) > used * REPACK_TOLERANCE + 1e-6;
  const unit = input.unit;
  const facts = `Seharusnya sisa ${formatQuantity(expected)} ${unit} untuk ${formatQuantity(packs)} ${job.outputUnit} · tercatat sisa ${formatQuantity(input.returnedQty)} ${unit}`;
  if (!off) return <p className="text-sm text-parang-muted">{facts}</p>;
  const gap = `${formatQuantity(Math.abs(difference))} ${unit}`;
  return (
    <p className="text-sm font-medium text-status-low">
      {facts}: {difference < 0 ? `${gap} lebih banyak terpakai` : `${gap} lebih sedikit terpakai`}
    </p>
  );
}

function InputList({ job, audit }: { job: Job; audit: boolean }) {
  const { inputs } = job;
  return (
    <ul className="divide-y divide-parang-divider">
      {inputs.map((input) => (
        <li key={input.id} className="py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium text-parang-text">{input.name}</span>
            <span className="shrink-0 tabular-nums text-parang-text">
              {formatQuantity(input.takenQty)} {input.unit}
            </span>
          </div>
          <p className="text-sm text-parang-muted">
            {joinFacts(
              `Sumber: ${SOURCE_LABELS[input.sourceType]}`,
              `Standar ${formatQuantity(input.standardQty)} ${input.unit}`,
              input.returnedQty > 0 && `Dikembalikan ${formatQuantity(input.returnedQty)} ${input.unit}`
            )}
          </p>
          {audit && <LeftoverCheck job={job} input={input} />}
        </li>
      ))}
    </ul>
  );
}

/** `audit` adds the expected-leftover check, for TL and managers only. */
export function JobDetails({ job, audit = false }: { job: Job; audit?: boolean }) {
  return (
    <div className="space-y-3 text-base">
      <InputList job={job} audit={audit} />
      {job.issues.length > 0 && (
        <WarningNote>
          <p className="font-semibold">Kendala dilaporkan</p>
          <ul className="mt-1 space-y-1">
            {job.issues.map((issue) => (
              <li key={issue.id}>{issueText(issue, job.inputs)}</li>
            ))}
          </ul>
        </WarningNote>
      )}
      <DetailList
        rows={[
          { label: "Dimulai", value: joinFacts(job.operatorName, formatWhen(job.startedAt)) },
          job.finishedAt && { label: "Diselesaikan", value: joinFacts(job.finishedBy, formatWhen(job.finishedAt)) },
          job.finishedAt && {
            label: "Hasil",
            value: `${formatQuantity(job.actualOutput ?? 0)} dari ${formatQuantity(job.standardOutput)} ${job.outputUnit}`,
          },
          job.reason && { label: "Keterangan", value: job.reason },
          job.checkedAt && { label: "Diperiksa", value: joinFacts(job.checkedBy, formatWhen(job.checkedAt)) },
          job.cancelledAt && {
            label: "Dibatalkan",
            value: joinFacts(job.cancelledBy, formatWhen(job.cancelledAt)),
            bad: true,
          },
          job.cancelledAt && { label: "Alasan pembatalan", value: job.cancelReason, bad: true },
        ]}
      />
    </div>
  );
}
