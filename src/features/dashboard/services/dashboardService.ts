import { getSession } from "../../auth/services/authService";
import type { FiscalDocumentRecord } from "../../documents/services/documentService";

interface ApiResponse<T> {
  success: boolean;
  mensaje?: string | null;
  data?: T | null;
}

export interface DashboardSummary {
  timbresDisponibles: number;
  cfdiEmitidos: number;
  entidadesFiscales: number;
  comprobantesRecientes: FiscalDocumentRecord[];
}

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

export async function getDashboardSummary(signal?: AbortSignal) {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");

  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/comprobantes/resumen`, {
      signal,
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("No fue posible comunicarse con Carti.");
  }

  const result = await response.json().catch(() => undefined) as ApiResponse<DashboardSummary> | undefined;
  if (!response.ok || !result?.success || !result.data) {
    throw new Error(result?.mensaje ?? "No fue posible consultar el resumen del panel.");
  }
  return result.data;
}
