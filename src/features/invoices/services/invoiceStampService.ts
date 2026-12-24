import { getSession } from "../../auth/services/authService";

interface ApiResponse<T> {
  success: boolean;
  mensaje?: string | null;
  data?: T | null;
}

export interface InvoiceTaxPayload {
  importeImpuesto: number;
  baseImpuesto: number;
  impuesto: string;
  tasaOCuota: string;
}

export interface InvoiceConceptPayload {
  claveProdServ: string;
  noIdentificacion: string;
  descripcion: string;
  cantidad: number;
  claveUnidad: string;
  unidad: string;
  valorUnitario: number;
  importe: number;
  objetoImp: string;
  descuento: number;
  impuestos: InvoiceTaxPayload[];
}

export interface StampInvoicePayload {
  serie?: string;
  folioInterno: string;
  fecha: string;
  cveMetodoPago: string;
  metodoPago: string;
  cveFormaPago: string;
  formaPago: string;
  subTotal: number;
  descuentos: number;
  impuestos: number;
  retenciones: number;
  total: number;
  rfcEmisor: string;
  emisor: string;
  cveRegimenEmisor: string;
  regimenEmisor: string;
  lugarExpedicion: string;
  rfcReceptor: string;
  receptor: string;
  cveRegimenReceptor: string;
  regimenReceptor: string;
  domicilioFiscalReceptor: string;
  cveUsoCFDI: string;
  usoCFDI: string;
  conceptos: InvoiceConceptPayload[];
}

export interface StampInvoiceResult {
  folio?: string;
  noCertificadoSat: string;
  noCertificadoEmisor: string;
  uuid: string;
  selloSat: string;
  selloEmisor: string;
  fechaTimbrado: string;
  cadenaOriginalSat: string;
  cfdiXmlBase64: string;
  pdfBase64?: string | null;
}

const apiUrl = (import.meta.env.VITE_API_URL ?? "http://localhost:5159").replace(/\/$/, "");

export async function stampInvoice(payload: StampInvoicePayload, cotizacionGuid?: string): Promise<StampInvoiceResult> {
  const token = getSession()?.token;
  if (!token) throw new Error("Tu sesión expiró. Inicia sesión nuevamente.");

  let response: Response;
  try {
    response = await fetch(`${apiUrl}/api/facturacion/emitir-cfdi${cotizacionGuid ? `?cotizacionGuid=${encodeURIComponent(cotizacionGuid)}` : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("No fue posible comunicarse con el servicio de timbrado.");
  }

  let result: ApiResponse<StampInvoiceResult> | undefined;
  try { result = await response.json() as ApiResponse<StampInvoiceResult>; } catch { /* La infraestructura puede responder sin JSON. */ }
  if (!response.ok || !result?.success || !result.data) {
    throw new Error(result?.mensaje ?? "No fue posible timbrar la factura.");
  }
  return result.data;
}

export function downloadStampedXml(result: StampInvoiceResult, folio: string) {
  const binary = window.atob(result.cfdiXmlBase64);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/xml;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `CFDI_${folio}_${result.uuid}.xml`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function pdfDataUrl(result: StampInvoiceResult) {
  return result.pdfBase64 ? `data:application/pdf;base64,${result.pdfBase64}` : undefined;
}

export function downloadStampedPdf(result: StampInvoiceResult, folio: string) {
  if (!result.pdfBase64) throw new Error("El PDF del comprobante no está disponible.");
  const anchor = document.createElement("a");
  anchor.href = `data:application/pdf;base64,${result.pdfBase64}`;
  anchor.download = `CFDI_${folio}_${result.uuid}.pdf`;
  anchor.click();
}
