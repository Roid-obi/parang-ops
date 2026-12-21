import { Plus } from "lucide-react";
import { useState } from "react";
import { cancelJob, fetchJobs, fetchRecipes, finishJob } from "../../api/portal";
import { JobDetails, JobSummary, plannedText } from "../../components/portal/JobDetails";
import IssueForm from "../../components/portal/IssueForm";
import StartJobForm from "../../components/portal/StartJobForm";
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
  SuccessNote,
  TextField,
  LoadingNote,
} from "../../components/portal/ui";
import { usePortalData, useSubmit, useSubScreen } from "../../hooks/usePortal";
import { Job, JobInput, JobType, Recipe } from "../../types/portal";
import { formatQuantity, parseQuantity } from "../../utils/quantity";

const TEXT = {
  PREP: {
    title: "Prep",
    subtitle: "Catat pada saat mulai, saat terjadi kendala, dan saat selesai.",
    start: "Mulai prep",
    pick: "Pilih item prep",
    stock: "Siap pakai",
    none: "Belum ada resep prep. Hubungi admin untuk menambahkannya di menu Prep Items.",
  },
  REPACK: {
    title: "Repack",
    subtitle: "Catat pada saat mulai, saat terjadi kendala, dan saat selesai.",
    start: "Mulai repack",
    pick: "Pilih item repack",
    stock: "Stok saat ini",
    none: "Belum ada ukuran kemasan. Hubungi admin untuk menambahkannya di menu Repacked Items.",
  },
} as const;

type Screen =
  | { kind: "pick" }
  | { kind: "start"; recipe: Recipe }
  | { kind: "job"; job: Job }
  | { kind: "issue"; job: Job }
  | { kind: "finish"; job: Job };

/** The Prep and Repack portals: the same steps on different material. */
export default function JobPortal({ type }: { type: JobType }) {
  const text = TEXT[type];
  const { data, error, reload } = usePortalData(async () => {
    const [recipes, jobs] = await Promise.all([fetchRecipes(type), fetchJobs(type)]);
    return { recipes, jobs };
  });
  const { screen, open, close } = useSubScreen<Screen>();
  const [notice, setNotice] = useState<string | null>(null);

  function finish(message: string) {
    setNotice(message);
    close();
    void reload();
  }

  switch (screen?.kind) {
    case "pick":
      return (
        <PortalPage title={text.pick} onBack={close}>
          {data?.recipes.length === 0 && <EmptyNote>{text.none}</EmptyNote>}
          {data?.recipes.map((recipe) => (
            <CardButton key={recipe.id} onClick={() => open({ kind: "start", recipe })}>
              <span className="block text-base font-semibold text-parang-text">{recipe.name}</span>
              <span className="block text-sm text-parang-muted">
                {text.stock} {formatQuantity(recipe.stock)} {recipe.outputUnit}
              </span>
            </CardButton>
          ))}
        </PortalPage>
      );
    case "start":
      return (
        <PortalPage title={screen.recipe.name} onBack={() => open({ kind: "pick" })}>
          <StartJobForm
            type={type}
            recipe={screen.recipe}
            onStarted={() => finish(`${screen.recipe.name} dimulai. Bahan telah dikurangi dari stok.`)}
          />
        </PortalPage>
      );
    case "issue":
      return (
        <PortalPage
          title="Laporkan kendala"
          subtitle={screen.job.name}
          onBack={() => open({ kind: "job", job: screen.job })}
        >
          <IssueForm
            job={screen.job}
            onSaved={(job) => {
              void reload();
              open({ kind: "job", job });
            }}
          />
        </PortalPage>
      );
    case "finish":
      return (
        <PortalPage
          title={`Selesaikan ${screen.job.name}`}
          subtitle={plannedText(screen.job)}
          onBack={() => open({ kind: "job", job: screen.job })}
        >
          <FinishForm
            job={screen.job}
            onFinished={(job) =>
              finish(`${job.name} selesai. ${formatQuantity(job.actualOutput ?? 0)} ${job.outputUnit} ditambahkan ke stok.`)
            }
          />
        </PortalPage>
      );
    case "job": {
      const { job } = screen;
      return (
        <PortalPage title={job.name} subtitle={plannedText(job)} onBack={close}>
          {job.status === "IN_PROGRESS" && (
            <div className="space-y-3">
              <PortalButton onClick={() => open({ kind: "finish", job })}>Selesaikan pekerjaan</PortalButton>
              <PortalButton kind="secondary" onClick={() => open({ kind: "issue", job })}>
                Laporkan kendala
              </PortalButton>
            </div>
          )}
          <Card>
            <JobDetails job={job} />
          </Card>
          {job.status === "IN_PROGRESS" && (
            <CancelWithReason
              label="Batalkan pekerjaan"
              warning="Seluruh bahan yang tidak terbuang akan dikembalikan ke stok."
              onCancel={async (reason) => {
                await cancelJob(job.id, reason);
                finish(`${job.name} dibatalkan. Bahan dikembalikan ke stok.`);
              }}
            />
          )}
        </PortalPage>
      );
    }
  }

  const running = data?.jobs.filter((job) => job.status === "IN_PROGRESS") ?? [];
  const past = data?.jobs.filter((job) => job.status !== "IN_PROGRESS") ?? [];
  return (
    <PortalPage title={text.title} subtitle={text.subtitle}>
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={!data} onClick={() => open({ kind: "pick" })}>
        <Plus className="h-5 w-5" />
        {text.start}
      </PortalButton>
      {!data ? (
        !error && <LoadingNote />
      ) : (
        <>
          <Section title="Dalam proses" count={running.length}>
            {running.length === 0 && <EmptyNote>Tidak ada pekerjaan yang sedang berjalan.</EmptyNote>}
            {running.map((job) => (
              <CardButton key={job.id} onClick={() => open({ kind: "job", job })}>
                <JobSummary job={job} />
              </CardButton>
            ))}
          </Section>
          {past.length > 0 && (
            <Section title="7 hari terakhir" count={past.length}>
              {past.map((job) => (
                <CardButton key={job.id} onClick={() => open({ kind: "job", job })}>
                  <JobSummary job={job} />
                </CardButton>
              ))}
            </Section>
          )}
        </>
      )}
    </PortalPage>
  );
}

const roundOff = (value: number) => Math.round(value * 100) / 100;

/** What is left of one input for a given number of packs; null until packs are counted. */
function expectedLeft(job: Job, input: JobInput, packs: number): number | null {
  if (job.type !== "REPACK" || !(packs > 0) || job.plannedQty <= 0) return null;
  return roundOff(input.takenQty - lostOf(job, input) - (input.standardQty / job.plannedQty) * packs);
}

const lostOf = (job: Job, input: JobInput) =>
  job.issues.filter((issue) => issue.inputId === input.id).reduce((sum, issue) => sum + issue.quantity, 0);

function LeftoverHint({ job, input, packs }: { job: Job; input: JobInput; packs: number }) {
  const lost = lostOf(job, input);
  const left = expectedLeft(job, input, packs);
  const facts = [
    `Diambil ${formatQuantity(input.takenQty)} ${input.unit}`,
    lost > 0 && `sudah dilaporkan terbuang ${formatQuantity(lost)} ${input.unit}`,
  ].filter(Boolean);
  return (
    <>
      {facts.join(" · ")}
      {left !== null && left < -(input.takenQty * 0.02) && (
        <span className="block font-medium text-status-low">
          Bahan ini tidak cukup untuk {formatQuantity(packs)} kemasan. Periksa jumlah kemasan atau kendala yang dilaporkan.
        </span>
      )}
      {input.sourceType === "REPACKED" && ". Hanya kemasan utuh yang dapat dikembalikan"}
    </>
  );
}

function FinishForm({ job, onFinished }: { job: Job; onFinished: (job: Job) => void }) {
  const [output, setOutput] = useState("");
  const [leftovers, setLeftovers] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const { saving, error, submit } = useSubmit();
  const packs = parseQuantity(output);

  /** Every leftover is counted or weighed by the operator; nothing is filled in for them. */
  const leftoverText = (input: JobInput) => leftovers[input.id] ?? "";

  const save = () =>
    submit(async () => {
      const quantity = parseQuantity(output);
      if (Number.isNaN(quantity)) throw new Error("Isi jumlah hasil. Isi 0 jika tidak ada hasil.");
      const returned: Record<string, number> = {};
      for (const input of job.inputs) {
        const text = leftoverText(input).trim();
        const amount = text === "" ? 0 : parseQuantity(text);
        if (Number.isNaN(amount)) throw new Error(`Sisa ${input.name} tidak valid. Masukkan angka.`);
        returned[input.id] = amount;
      }
      onFinished(await finishJob(job.id, { output: quantity, returned, reason }));
    });

  return (
    <div className="space-y-5">
      <QuantityField
        label={job.type === "PREP" ? "Jumlah hasil" : "Jumlah kemasan"}
        hint={
          job.type === "PREP"
            ? `Timbang atau takar hasil. Standar resep: ${formatQuantity(job.standardOutput)} ${job.outputUnit}.`
            : `Hitung jumlah kemasan. Target: ${formatQuantity(job.standardOutput)}.`
        }
        unit={job.outputUnit}
        value={output}
        onChange={setOutput}
      />
      <Section title="Sisa bahan yang dikembalikan">
        <p className="text-sm text-parang-muted">
          Timbang atau hitung yang benar-benar tersisa. Bahan yang sudah dilaporkan terbuang tidak dihitung lagi. Kosongkan
          jika habis.
        </p>
        {job.inputs
          .filter((input) => input.takenQty > 0)
          .map((input) => (
            <QuantityField
              key={input.id}
              label={input.name}
              hint={<LeftoverHint job={job} input={input} packs={packs} />}
              unit={input.unit}
              value={leftoverText(input)}
              onChange={(value) => setLeftovers((prev) => ({ ...prev, [input.id]: value }))}
            />
          ))}
      </Section>
      <TextField
        label="Catatan"
        hint="Wajib diisi jika hasil berbeda jauh dari standar resep."
        value={reason}
        onChange={setReason}
        multiline
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      <PortalButton disabled={saving} onClick={save}>
        {saving ? "Menyimpan…" : "Selesai dan masukkan ke stok"}
      </PortalButton>
    </div>
  );
}
