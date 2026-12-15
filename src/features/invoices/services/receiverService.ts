import { getSession } from "../../auth/services/authService";

interface ApiResponse<T> {
  success: boolean;
  mensaje?: string | null;
  data?: T | null;
}

interface ReceptorDto {
  guid: string;
  razonSocial: string;
  rfc: string;
  codigoPostal: string;
  correoElectronico?: string | null;
  satRegimenFiscalId: number;
  satRegimenFiscalClave: string;
  satRegimenFiscalNombre: string;
}

export interface Receiver {
  id: string;
  name: string;
  rfc: string;
  regime: string;
  regimeId: number;
  regimeCode: string;
  regimeName: string;
  postalCode: string;
  email: string;
}

export interface CreateReceiverRequest {
  razonSocial: string;
  rfc: string;
  codigoPostal: string;
  correoElectronico?: string;
  satRegimenFiscalId: number;
}

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

const mapReceiver = (item: ReceptorDto): Receiver => ({
  id: item.guid,
  name: item.razonSocial,
  rfc: item.rfc,
  regime: `${item.satRegimenFiscalClave} · ${item.satRegimenFiscalNombre}`,
  regimeId: item.satRegimenFiscalId,
  regimeCode: item.satRegimenFiscalClave,
  regimeName: item.satRegimenFiscalNombre,
  postalCode: item.codigoPostal,
  email: item.correoElectronico ?? "",
});

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");

  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new Error("No fue posible comunicarse con el servicio de clientes.");
  }

  let result: ApiResponse<T> | undefined;
  try { result = await response.json() as ApiResponse<T>; } catch { /* La infraestructura puede responder sin JSON. */ }
  if (!response.ok || !result?.success || result.data == null) {
    throw new Error(result?.mensaje ?? "No fue posible completar la operación con el cliente.");
  }
  return result.data;
}

export async function searchReceivers(search = "", signal?: AbortSignal): Promise<Receiver[]> {
  const query = search.trim() ? `?busqueda=${encodeURIComponent(search.trim())}` : "";
  const data = await request<ReceptorDto[]>(`/api/receptores${query}`, { signal });
  return data.map(mapReceiver);
}

export async function createReceiver(payload: CreateReceiverRequest): Promise<Receiver> {
  const data = await request<ReceptorDto>("/api/receptores", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return mapReceiver(data);
}
