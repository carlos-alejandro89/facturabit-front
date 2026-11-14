import { getSession } from "../../auth/services/authService";

interface ApiResponse<T> { success: boolean; mensaje?: string | null; data?: T | null; }
export interface SavedDraft { guid: string; emisorGuid: string; receptorNombre: string; receptorRfc: string; createdAt: string; }
export interface SaveDraftPayload { emisorGuid: string; receptorNombre: string; receptorRfc: string; contenido: unknown; }

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

export async function saveInvoiceDraft(payload: SaveDraftPayload): Promise<SavedDraft> {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");
  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/borradores`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch { throw new Error("No fue posible comunicarse con Carti."); }
  const result = await response.json().catch(() => undefined) as ApiResponse<SavedDraft> | undefined;
  if (!response.ok || !result?.success || !result.data) throw new Error(result?.mensaje ?? "No fue posible guardar el borrador.");
  return result.data;
}
