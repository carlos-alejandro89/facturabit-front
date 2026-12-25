import { ExternalLink, Printer, ZoomIn, ZoomOut } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

export function DocumentPdfViewer({ pdfPath, title, sidebar, empty = "El PDF no está disponible." }: { pdfPath: string; title: string; sidebar: ReactNode; empty?: ReactNode }) {
  const [zoom, setZoom] = useState(100);
  const pdfUrl = pdfPath ? `${pdfPath}#toolbar=0&navpanes=0&zoom=${zoom}` : "";
  const printPdf = () => {
    if (!pdfPath) return toast.warning("El PDF del comprobante no está disponible.");
    const win = window.open(pdfPath, "_blank", "noopener,noreferrer");
    if (!win) toast.warning("Permite ventanas emergentes para imprimir el PDF.");
  };
  return <section className="mt-5 overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-white shadow-[0_14px_45px_rgba(16,68,60,.08)]">
    <div className="grid lg:grid-cols-[21rem_minmax(0,1fr)]">
      <aside className="border-b border-[var(--color-border)] p-5 lg:border-b-0 lg:border-r">{sidebar}</aside>
        <div className="min-w-0 bg-[var(--color-paper)]/55">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] bg-white px-5 py-3">
            <div><p className="section-kicker">Vista previa</p><strong className="mt-1 block text-xs">{title}</strong></div>
            <div className="flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1">
              <button type="button" onClick={() => setZoom((value) => Math.max(50, value - 10))} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Alejar"><ZoomOut size={15} /></button>
              <span className="w-12 text-center text-[.6rem] font-semibold text-[var(--color-muted)]">{zoom}%</span>
              <button type="button" onClick={() => setZoom((value) => Math.min(180, value + 10))} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Acercar"><ZoomIn size={15} /></button>
              <button type="button" onClick={printPdf} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Abrir para imprimir"><Printer size={15} /></button>
              <button type="button" onClick={printPdf} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Abrir PDF"><ExternalLink size={15} /></button>
            </div>
          </header>
          <div className="h-[calc(100vh-15rem)] min-h-[38rem] p-4 sm:p-6">{pdfUrl ? <iframe key={pdfUrl} src={pdfUrl} title={title} className="h-full w-full rounded-xl border border-[var(--color-border)] bg-white shadow-[0_10px_30px_rgba(12,52,47,.1)]" /> : <div className="grid h-full place-items-center rounded-xl border border-dashed border-[var(--color-border)] bg-white text-xs text-[var(--color-muted)]">{empty}</div>}</div>
        </div>
    </div>
  </section>;
}
