import { ChevronLeft, ChevronRight, Copy, EllipsisVertical, FileCheck2, FileText, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PanelPageHeader } from "../../../shared/components/PanelPageHeader";
import { listQuotes, quotePdf, type Quote } from "../services/quoteService";

export function QuotesPage({ onCapture }: { onCapture: (quote: Quote, bill: boolean) => void }) {
  const [quotes, setQuotes] = useState<Quote[]>();
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ url: string; folio: string }>();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("Todas");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [menu, setMenu] = useState<string>();
  const filters = ["Todas", "Completadas", "Facturadas"];
  const filtered = (quotes ?? []).filter(quote => {
    const term = query.trim().toLowerCase();
    return (filter === "Todas" || quote.facturada === (filter === "Facturadas")) &&
      [String(quote.folio).padStart(6, "0"), quote.receptorNombre, quote.receptorRfc].some(value => value.toLowerCase().includes(term));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / 10));
  const visible = filtered.slice((page - 1) * 10, page * 10);
  const actionClass = "grid size-8 place-items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-35";
  const tooltipClass = "pointer-events-none absolute bottom-[calc(100%+.5rem)] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg bg-[#171918] px-2.5 py-1.5 text-[.55rem] font-medium text-white opacity-0 shadow-lg transition group-hover/action:opacity-100 group-focus-within/action:opacity-100";
  useEffect(() => {
    const controller = new AbortController();
    listQuotes(controller.signal).then(setQuotes).catch((err: Error) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function view(quote: Quote) {
    setBusy(true);
    try {
      setPreview({ url: URL.createObjectURL(await quotePdf(quote.guid)), folio: String(quote.folio).padStart(6, "0") });
    } catch (err) { toast.error(err instanceof Error ? err.message : "No se pudo abrir el PDF."); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto w-full max-w-[88rem]">
    <PanelPageHeader eyebrow="Operación comercial" title="Cotizaciones" description="Consulta, imprime o convierte tus cotizaciones en factura." />
    <section className="mt-5 overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white shadow-[0_5px_20px_rgba(20,59,53,.025)]">
      <div className="flex flex-col gap-3 border-b border-[var(--color-border)] px-4 pt-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:pt-0">
        <nav className="flex min-w-0 gap-1 overflow-x-auto" aria-label="Filtrar por estatus">
          {filters.map(label => <button key={label} type="button" aria-pressed={filter === label} onClick={() => { setFilter(label); setPage(1); setMenu(undefined); }} className={`relative shrink-0 px-3 py-4 text-[.66rem] font-medium after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full ${filter === label ? "text-[var(--color-brand)] after:bg-[var(--color-accent)]" : "text-[var(--color-muted)] hover:text-[var(--color-brand)]"}`}>{label}</button>)}
        </nav>
        <label className="mb-3 flex h-9 min-w-0 items-center gap-2 rounded-xl border border-[#e4e9e6] px-3 text-[var(--color-muted)] focus-within:border-[var(--color-brand)]/40 lg:mb-0 lg:w-64">
          <Search size={14} /><input aria-label="Buscar cotización" value={query} onChange={event => { setQuery(event.target.value); setPage(1); setMenu(undefined); }} placeholder="Buscar cotización..." className="min-w-0 flex-1 bg-transparent text-[.68rem] outline-none" />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[42rem] border-collapse text-left">
          <thead className="bg-[#fcfbf8] text-[.58rem] uppercase tracking-[.08em] text-[var(--color-muted)]"><tr>{["Folio", "Receptor", "Emisión", "Estatus"].map(label => <th key={label} className="px-5 py-3.5">{label}</th>)}<th className="w-16 px-5 py-3.5"><span className="sr-only">Acciones</span></th></tr></thead>
          <tbody>{visible.map(quote => {
            const folio = String(quote.folio).padStart(6, "0");
            const open = menu === quote.guid;
            return <tr key={quote.guid} className="border-t border-[var(--color-border)] transition hover:bg-[#fcfdfc]">
              <td className="px-5 py-4 text-xs font-semibold text-[var(--color-brand)]">{folio}</td>
              <td className="px-5 py-4"><div className="flex items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--color-brand)] text-[.62rem] font-semibold text-white">{quote.receptorNombre.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span><div><strong className="block max-w-[16rem] truncate text-xs font-medium" title={quote.receptorNombre}>{quote.receptorNombre}</strong><small className="mt-1 block text-[.6rem] text-[var(--color-muted)]">RFC: {quote.receptorRfc}</small></div></div></td>
              <td className="whitespace-nowrap px-5 py-4 text-[.68rem] text-[var(--color-muted)]">{new Date(quote.createdAt).toLocaleDateString("es-MX")}</td>
              <td className="px-5 py-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-[.6rem] font-medium ${quote.facturada ? "bg-[var(--color-success-soft)] text-[var(--color-success)]" : "bg-[var(--color-paper)] text-[var(--color-brand)]"}`}>{quote.facturada ? "Facturada" : "Completada"}</span></td>
              <td className="relative px-5 py-4">
                <div className={`absolute right-[3.65rem] top-1/2 z-10 flex -translate-y-1/2 items-center rounded-full border border-[var(--color-border)] bg-white p-1 shadow-[0_8px_24px_rgba(8,52,46,.12)] transition-all duration-200 ease-out ${open ? "visible translate-x-0 opacity-100" : "invisible translate-x-2 opacity-0"}`}>
                  <span className="group/action relative"><button type="button" aria-label="Ver cotización" className={`${actionClass} text-[#c84b3f] hover:bg-[#fff0ed]`} disabled={busy} onClick={() => { setMenu(undefined); void view(quote); }}><FileText size={15} strokeWidth={1.8} /></button><span aria-hidden="true" className={tooltipClass}>Ver cotización</span></span>
                  <span className="group/action relative"><button type="button" aria-label="Facturar" className={`${actionClass} text-[var(--color-success)] hover:bg-[var(--color-success-soft)]`} disabled={quote.facturada} onClick={() => onCapture(quote, true)}><FileCheck2 size={15} strokeWidth={1.8} /></button><span aria-hidden="true" className={tooltipClass}>Facturar</span></span>
                  <span className="group/action relative"><button type="button" aria-label="Clonar" className={`${actionClass} text-[var(--color-brand)] hover:bg-[var(--color-success-soft)]`} onClick={() => onCapture(quote, false)}><Copy size={15} strokeWidth={1.8} /></button><span aria-hidden="true" className={tooltipClass}>Clonar</span></span>
                </div>
                <button type="button" aria-label={`Opciones de ${folio}`} aria-expanded={open} onClick={() => setMenu(open ? undefined : quote.guid)} className={`grid size-8 place-items-center rounded-lg transition ${open ? "bg-[var(--color-brand)] text-white shadow-[0_5px_14px_rgba(9,74,66,.18)]" : "text-[var(--color-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-brand)]"}`}><EllipsisVertical size={15} /></button>
              </td>
            </tr>;
          })}
          {!visible.length && <tr><td colSpan={5} className="px-5 py-12 text-center text-xs text-[var(--color-muted)]"><span role="status">{error || (!quotes ? "Cargando cotizaciones…" : quotes.length ? "No encontramos cotizaciones con los filtros seleccionados." : "Aún no hay cotizaciones.")}</span></td></tr>}
          </tbody>
        </table>
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] px-5 py-3">
        <p className="text-[.63rem] text-[var(--color-muted)]">Mostrando {visible.length} de {filtered.length} cotizaciones</p>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => { setPage(page - 1); setMenu(undefined); }} className="grid size-8 place-items-center rounded-lg border border-[var(--color-border)] disabled:opacity-35"><ChevronLeft size={14} /></button>
          <span aria-label={`Página ${page} de ${totalPages}`} className="grid size-8 place-items-center rounded-lg bg-[var(--color-accent)] text-[.65rem] font-semibold text-[var(--color-brand-deep)]">{page}</span>
          <button type="button" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => { setPage(page + 1); setMenu(undefined); }} className="grid size-8 place-items-center rounded-lg border border-[var(--color-border)] disabled:opacity-35"><ChevronRight size={14} /></button>
        </div>
      </footer>
    </section>
    {preview && <div role="dialog" aria-modal="true" aria-label="Visor de cotización" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
      <div className="w-full max-w-5xl rounded-2xl bg-white p-4">
        <header className="mb-3 flex items-center justify-between gap-3"><strong>Cotización {preview.folio}</strong><div className="flex gap-4 text-sm"><a href={preview.url} download={`Cotizacion-${preview.folio}.pdf`}>Descargar PDF</a><button type="button" onClick={() => setPreview(undefined)}>Cerrar</button></div></header>
        <iframe src={preview.url} title="PDF de la cotización (incluye impresión)" className="h-[75vh] w-full rounded-lg border" />
      </div>
    </div>}
  </section>;
}
