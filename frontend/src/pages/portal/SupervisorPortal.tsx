import { useState } from "react";
import { cancelIntake, cancelJob, checkIntake, checkJob, fetchIntakes, fetchJobs } from "../../api/portal";
import { IntakeDetails, IntakeSummary, isShort } from "../../components/portal/IntakeDetails";
import { JobDetails, JobSummary } from "../../components/portal/JobDetails";
import {
  CancelWithReason,
  Card,
  CardButton,
  EmptyNote,
  ErrorNote,
  PortalButton,
  PortalPage,
  Section,
  SuccessNote,
  InfoNote,
  LoadingNote,
  WarningNote,
} from "../../components/portal/ui";
import { useAuth } from "../../context/AuthContext";
import { usePortalData, useSubmit, useSubScreen } from "../../hooks/usePortal";
import { Intake, Job } from "../../types/portal";
import { formatQuantity } from "../../utils/quantity";

/** Enough prep jobs to find it odd that none was a gram off. */
const EXACT_STREAK = 5;

type Entry = { kind: "job"; job: Job } | { kind: "intake"; intake: Intake };

/** One shape for both kinds of record, so the lists can mix them. */
function describe(entry: Entry, accountId: string | undefined) {
  if (entry.kind === "job") {
    const { job } = entry;
    return {
      id: job.id,
      name: job.name,
      isOpen: job.status === "IN_PROGRESS",
      needsCheck: job.status === "DONE" && !job.checkedAt,
      flags: job.flags,
      isOwn: [job.operatorId, job.finishedById].includes(accountId ?? ""),
      check: () => checkJob(job.id),
      cancel: (reason: string) => cancelJob(job.id, reason),
      canCancel: job.status !== "CANCELLED" && job.actualOutput !== 0,
    };
  }
  const { intake } = entry;
  return {
    id: intake.id,
    name: intake.supplier,
    isOpen: intake.status === "WAITING",
    needsCheck: intake.status === "RECEIVED" && !intake.checkedAt,
    flags: intake.items
      .filter(isShort)
      .map((item) => `${item.name}: tercatat ${formatQuantity(item.quantity)} ${item.buyUnit}, diterima ${formatQuantity(item.receivedQty!)} ${item.buyUnit}`),
    isOwn: [intake.purchasedById, intake.receivedById].includes(accountId ?? ""),
    check: () => checkIntake(intake.id),
    cancel: (reason: string) => cancelIntake(intake.id, reason),
    canCancel: intake.status !== "CANCELLED",
  };
}

export default function SupervisorPortal() {
  const { user } = useAuth();
  const { data, error, reload } = usePortalData(async () => {
    const [jobs, intakes] = await Promise.all([fetchJobs(), fetchIntakes("all")]);
    return { jobs, intakes };
  });
  const { screen: entry, open, close } = useSubScreen<Entry>();
  const [notice, setNotice] = useState<string | null>(null);

  function finish(message: string) {
    setNotice(message);
    close();
    void reload();
  }

  if (entry) return <EntryScreen entry={entry} accountId={user?.accountId} onBack={close} onDone={finish} />;

  const entries: Entry[] = [
    ...(data?.jobs.map((job): Entry => ({ kind: "job", job })) ?? []),
    ...(data?.intakes.map((intake): Entry => ({ kind: "intake", intake })) ?? []),
  ];
  const described = entries.map((e) => ({ entry: e, ...describe(e, user?.accountId) }));
  const unchecked = described.filter((e) => e.needsCheck);
  const groups = [
    { title: "Perlu diperiksa", list: unchecked.filter((e) => e.flags.length > 0) },
    { title: "Dalam proses", list: described.filter((e) => e.isOpen) },
    { title: "Belum diperiksa, tanpa temuan", list: unchecked.filter((e) => e.flags.length === 0) },
    { title: "Sudah diperiksa atau dibatalkan", list: described.filter((e) => !e.isOpen && !e.needsCheck) },
  ].filter(({ list }) => list.length > 0);

  const prepDone = data?.jobs.filter((job) => job.type === "PREP" && job.status === "DONE") ?? [];
  const isSuspiciouslyExact =
    prepDone.length >= EXACT_STREAK && prepDone.every((job) => job.actualOutput === job.standardOutput);

  return (
    <PortalPage title="Pemeriksaan Harian" subtitle="Lakukan pemeriksaan paling lambat sebelum shift ditutup.">
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {isSuspiciouslyExact && (
        <WarningNote>
          Hasil {prepDone.length} prep terakhir sama persis dengan standar resep. Pastikan hasil prep benar-benar
          ditimbang.
        </WarningNote>
      )}
      {!data && !error && <LoadingNote />}
      {data && groups.length === 0 && <EmptyNote>Belum ada catatan minggu ini.</EmptyNote>}
      {groups.map(({ title, list }) => (
        <Section key={title} title={title} count={list.length}>
          {list.map((item) => (
            <CardButton key={item.id} onClick={() => open(item.entry)}>
              {item.entry.kind === "job" ? (
                <JobSummary job={item.entry.job} />
              ) : (
                <IntakeSummary intake={item.entry.intake} />
              )}
              {item.needsCheck && item.flags.length > 0 && (
                <span className="mt-3 block space-y-0.5 border-t border-parang-divider pt-2.5 text-sm text-amber-900">
                  {item.flags.map((flag) => (
                    <span key={flag} className="block">
                      {flag}
                    </span>
                  ))}
                </span>
              )}
            </CardButton>
          ))}
        </Section>
      ))}
    </PortalPage>
  );
}

function EntryScreen({
  entry,
  accountId,
  onBack,
  onDone,
}: {
  entry: Entry;
  accountId: string | undefined;
  onBack: () => void;
  onDone: (message: string) => void;
}) {
  const { name, needsCheck, flags, isOwn, check, cancel, canCancel } = describe(entry, accountId);
  const { saving, error, submit } = useSubmit();
  return (
    <PortalPage title={name} onBack={onBack}>
      {flags.length > 0 && (
        <WarningNote>
          <p className="font-semibold">Temuan</p>
          <ul className="mt-1 space-y-1">
            {flags.map((flag) => (
              <li key={flag}>{flag}</li>
            ))}
          </ul>
        </WarningNote>
      )}
      <Card>
        {entry.kind === "job" ? <JobDetails job={entry.job} audit /> : <IntakeDetails intake={entry.intake} />}
      </Card>
      {needsCheck && isOwn && <InfoNote>Catatan ini Anda buat sendiri, sehingga harus diperiksa oleh petugas lain.</InfoNote>}
      {error && <ErrorNote>{error}</ErrorNote>}
      {needsCheck && !isOwn && (
        <PortalButton
          disabled={saving}
          onClick={() =>
            submit(async () => {
              await check();
              onDone(`${name} telah diperiksa.`);
            })
          }
        >
          {saving ? "Menyimpan…" : "Tandai sudah diperiksa"}
        </PortalButton>
      )}
      {canCancel && (
        <CancelWithReason
          label="Batalkan catatan"
          warning="Stok akan dikembalikan ke kondisi sebelum catatan ini dibuat. Bahan yang terbuang tetap tercatat sebagai terbuang."
          onCancel={async (reason) => {
            await cancel(reason);
            onDone(`${name} dibatalkan.`);
          }}
        />
      )}
    </PortalPage>
  );
}
