import { getSession } from "../../auth/services/authService";

interface ApiResponse<T> { success: boolean; mensaje?: string | null; data?: T | null; }
export interface SatCatalogItem { id: number; guid: string; clave: string; descripcion: string; }
export interface SatInvoiceCatalogs { unidades: SatCatalogItem[]; usosCfdi: SatCatalogItem[]; formasPago: SatCatalogItem[]; metodosPago: SatCatalogItem[]; }

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

async function getCatalog(path: string, signal?: AbortSignal): Promise<SatCatalogItem[]> {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");
  const response = await fetch(`${apiUrl}/api/sat/${path}`, { headers: { Authorization: `Bearer ${token}` }, signal });
  let result: ApiResponse<SatCatalogItem[]> | undefined;
  try { result = await response.json() as ApiResponse<SatCatalogItem[]>; } catch { /* Puede responder sin JSON. */ }
  if (!response.ok || !result?.success || !result.data) throw new Error(result?.mensaje ?? "No fue posible consultar los catálogos del SAT.");
  return result.data;
}

export async function getInvoiceSatCatalogs(signal?: AbortSignal): Promise<SatInvoiceCatalogs> {
  const [unidades, usosCfdi, formasPago, metodosPago] = await Promise.all([
    getCatalog("unidades-medida", signal), getCatalog("usos-cfdi", signal),
    getCatalog("formas-pago", signal), getCatalog("metodos-pago", signal),
  ]);
  return { unidades, usosCfdi, formasPago, metodosPago };
}
