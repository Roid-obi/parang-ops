import { API_URL } from "./config";
import { NewTransactionForm, PaginatedTransactions, Transaction } from "../types/transaction";

const BASE_URL = `${API_URL}/api/transactions`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with status ${res.status}`);
  }
  return res.json();
}

export async function fetchTransactions(
  search = "",
  page = 1,
  limit = 10
): Promise<PaginatedTransactions> {
  const params = new URLSearchParams({
    search,
    page: String(page),
    limit: String(limit),
  });
  const res = await fetch(`${BASE_URL}?${params.toString()}`);
  return handleResponse(res);
}

/** Fetches every transaction matching the current search (no
 * pagination) — used to export the entire filtered list rather than
 * just the current page of Recent Sales Logs. */
export async function fetchAllTransactions(search = ""): Promise<Transaction[]> {
  const data = await fetchTransactions(search, 1, 1000);
  return data.items;
}

/** Finished products that were thrown away (Waste Log). */
export async function fetchWastedProducts(): Promise<Transaction[]> {
  const res = await fetch(`${BASE_URL}?category=WASTE&limit=1000`);
  return (await handleResponse<PaginatedTransactions>(res)).items;
}

export async function createTransaction(form: NewTransactionForm): Promise<Transaction> {
  // SALE and INTERNAL both carry a real price (Internal Consumption
  // records the real value of what was given away, even though it's
  // excluded from every revenue dashboard on the backend) — see
  // transactionController.ts's createTransaction for the matching rule.
  const carriesRealPrice = form.category === "SALE" || form.category === "INTERNAL";
  const res = await fetch(BASE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      category: form.category,
      menuId: form.menuId,
      quantity: Number(form.quantity),
      price: carriesRealPrice ? Number(form.price) : 0,
      paymentMethod: form.category === "SALE" ? form.paymentMethod : null,
      wasteReason: form.category === "WASTE" ? form.wasteReason : null,
      notes: form.notes || null,
    }),
  });
  return handleResponse(res);
}
