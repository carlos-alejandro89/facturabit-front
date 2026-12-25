import { getSession } from "../../auth/services/authService";
import type { InvoiceItem } from "../pages/NewInvoicePage";
import type { Receiver } from "./receiverService";

export interface QuoteContent { receiver: Receiver; items: InvoiceItem[]; vigencia?: string; tiempoEntrega?: string; }
export interface Quote { guid: string; folio: number; emisorGuid: string; receptorNombre: string; receptorRfc: string; createdAt: string; facturada: boolean; cfdiUuid?: string; contenido: QuoteContent; }

const api = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

async function request(path = "", init?: RequestInit) {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró.");
  const response = await fetch(`${api}/api/cotizaciones${path}`, { ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.mensaje ?? "No fue posible completar la operación de cotizaciones.");
  }
  return response;
}

export async function listQuotes(signal: AbortSignal): Promise<Quote[]> {
  return (await request("", { signal })).json();
}
export async function saveQuote(payload: { emisorGuid: string; receptorNombre: string; receptorRfc: string; contenido: QuoteContent }): Promise<Quote> {
  return (await request("", { method: "POST", body: JSON.stringify(payload) })).json();
}
export async function quotePdf(guid: string, signal?: AbortSignal): Promise<Blob> {
  return (await request(`/${encodeURIComponent(guid)}/pdf`, { signal })).blob();
}
export async function quoteRecipient(guid: string, signal: AbortSignal): Promise<{ email?: string | null }> {
  return (await request(`/${encodeURIComponent(guid)}/correo`, { signal })).json();
}
export async function emailQuote(guid: string, destinatarios: string[]): Promise<void> {
  await request(`/${encodeURIComponent(guid)}/correo`, { method: "POST", body: JSON.stringify({ destinatarios }) });
}
