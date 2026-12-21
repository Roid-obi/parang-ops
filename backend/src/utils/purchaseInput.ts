import { PurchasePaymentMethod } from "@prisma/client";
import { PortalError } from "./portal";

const PAYMENT_METHODS = Object.values(PurchasePaymentMethod) as string[];
const MAX_INVOICE_LENGTH = 100;
/** The form shrinks photos to a few hundred KB; this only stops an
 * oversized one sent some other way (Vercel refuses bodies over 4.5 MB). */
const MAX_RECEIPT_LENGTH = 3_000_000;
const RECEIPT_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

/** A problem with the request itself, reported to the user as a 400. */
export class InputError extends PortalError {}

export function parsePaymentMethod(value: unknown): PurchasePaymentMethod {
  if (typeof value !== "string" || !PAYMENT_METHODS.includes(value)) {
    throw new InputError("Pilih cara bayar: Tunai, Transfer, atau Utang.");
  }
  return value as PurchasePaymentMethod;
}

export function parseInvoiceNo(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw new InputError("No. nota tidak valid.");
  const trimmed = value.trim();
  if (trimmed.length > MAX_INVOICE_LENGTH) {
    throw new InputError(`No. nota maksimal ${MAX_INVOICE_LENGTH} karakter.`);
  }
  return trimmed || null;
}

export function parseReceipt(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > MAX_RECEIPT_LENGTH) {
    throw new InputError("Foto nota terlalu besar.");
  }
  if (!RECEIPT_PATTERN.test(value)) throw new InputError("Foto nota harus berupa gambar.");
  return value;
}
