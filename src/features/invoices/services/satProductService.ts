import { getSession } from "../../auth/services/authService";

interface ApiResponse<T> { success: boolean; mensaje?: string | null; data?: T | null; }
export interface SatProduct { clave: string; descripcion: string; }

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

export async function searchSatProducts(query: string, signal?: AbortSignal): Promise<SatProduct[]> {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");
  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/sat/productos-servicios?busqueda=${encodeURIComponent(query)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("No fue posible consultar el catálogo de productos y servicios SAT.");
  }
  let result: ApiResponse<SatProduct[]> | undefined;
  try { result = await response.json() as ApiResponse<SatProduct[]>; } catch { /* La infraestructura puede responder sin JSON. */ }
  if (!response.ok || !result?.success || !result.data) throw new Error(result?.mensaje ?? "No fue posible consultar el catálogo SAT.");
  return result.data;
}
