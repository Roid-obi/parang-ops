import {
  Intake,
  Job,
  JobType,
  NewIntake,
  Numbered,
  PurchaseOptions,
  Recipe,
} from "../types/portal";
import { API_URL } from "./config";

const BASE_URL = `${API_URL}/api/portal`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, init);
  } catch {
    throw new Error("Koneksi terputus. Periksa internet, lalu coba lagi. Data tidak akan tercatat dua kali.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message ?? "Gagal menyimpan. Silakan coba lagi.");
  return body;
}

/** Never cached: several people work from the same lists. */
const get = <T>(path: string) => request<T>(path, { cache: "no-store" });

const post = <T>(path: string, body: unknown = {}) =>
  request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const fetchPurchaseOptions = () => get<PurchaseOptions>("/purchases/options");
export const fetchIntakes = async (scope: "mine" | "all") =>
  (await get<{ items: Intake[] }>(`/purchases?scope=${scope}`)).items;
export const fetchReceipt = async (id: string) =>
  (await get<{ receiptPhoto: string | null }>(`/purchases/${id}/receipt`)).receiptPhoto;
export const createIntake = (intake: NewIntake) => post<Intake>("/purchases", intake);
export const receiveIntake = (id: string, lines: { itemId: string; receivedQty: number; note: string }[]) =>
  post<Intake>(`/purchases/${id}/receive`, { lines });
export const cancelIntake = (id: string, reason: string) => post<Intake>(`/purchases/${id}/cancel`, { reason });
export const checkIntake = (id: string) => post<Intake>(`/purchases/${id}/check`);

export const fetchRecipes = async (type: JobType) =>
  (await get<{ recipes: Recipe[] }>(`/jobs/options?type=${type}`)).recipes;
export const fetchJobs = async (type?: JobType) =>
  (await get<{ items: Job[] }>(type ? `/jobs?type=${type}` : "/jobs")).items;
export const startJob = (job: {
  clientKey: string;
  type: JobType;
  recipeId: string;
  plannedQty: number;
  taken: Record<string, number>;
}) => post<Job>("/jobs", job);
export const reportIssue = (
  jobId: string,
  issue: { clientKey: string; inputId: string; quantity: number; wasteReason: string; note: string }
) => post<Job>(`/jobs/${jobId}/issues`, issue);
export const finishJob = (
  jobId: string,
  result: { output: number; returned: Record<string, number>; reason: string }
) => post<Job>(`/jobs/${jobId}/finish`, result);
export const cancelJob = (jobId: string, reason: string) => post<Job>(`/jobs/${jobId}/cancel`, { reason });
export const checkJob = (jobId: string) => post<Job>(`/jobs/${jobId}/check`);

/** Whole Jakarta days, "YYYY-MM-DD". */
export interface Period {
  from: string;
  to: string;
}

export const fetchManagedPurchases = async ({ from, to }: Period) =>
  (await get<{ items: Numbered<Intake>[] }>(`/manage/purchases?from=${from}&to=${to}`)).items;
export const fetchManagedJobs = async (type: JobType, { from, to }: Period) =>
  (await get<{ items: Numbered<Job>[] }>(`/manage/jobs?type=${type}&from=${from}&to=${to}`)).items;
