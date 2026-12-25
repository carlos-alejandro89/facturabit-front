import { Download, Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PanelPageHeader } from "../../../shared/components/PanelPageHeader";
import { DocumentPdfViewer } from "./DocumentPdfViewer";
import { emailQuote, quotePdf, quoteRecipient, type Quote } from "../services/quoteService";

export function QuoteViewer({ quote, onBack }: { quote: Quote; onBack: () => void }) {
  const folio = String(quote.folio).padStart(6, "0");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [emailOpen, setEmailOpen] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    quotePdf(quote.guid, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(err => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "No se pudo cargar el PDF."); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [quote.guid, retry]);

  return <section className="mx-auto w-full max-w-[88rem]">
    <PanelPageHeader eyebrow="Cotización comercial" title={`Cotización ${folio}`} description={quote.receptorNombre} onBack={onBack} backLabel="Volver a cotizaciones" />
    <DocumentPdfViewer pdfPath={url} title="Representación impresa de la cotización"
      empty={<div role="status" className="p-8 text-center text-sm">{error || "Cargando el PDF…"}{error && <button type="button" className="ml-3 underline" onClick={() => { setError(""); setRetry(retry + 1); }}>Reintentar</button>}</div>}
      sidebar={<>
        <div className="rounded-2xl bg-[linear-gradient(145deg,var(--color-brand),var(--color-brand-deep))] p-5 text-white">
          <p className="text-[.55rem] font-bold uppercase tracking-[.14em] text-[var(--color-mint)]">Folio de cotización</p>
          <strong className="mt-2 block text-lg">{folio}</strong>
        </div>
        <div className="mt-5 rounded-xl bg-[var(--color-paper)]/60 p-4"><p className="section-kicker">Cliente</p><strong className="mt-1 block text-xs">{quote.receptorNombre}</strong><p className="mt-1 text-[.59rem] text-[var(--color-muted)]">RFC {quote.receptorRfc}</p></div>
        <div className="mt-5 grid gap-2">
          {url && <a href={url} download={`Cotizacion-${folio}.pdf`} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] text-[.67rem] font-bold text-[var(--color-brand-deep)]"><Download size={15} /> Descargar PDF</a>}
          <button type="button" onClick={() => setEmailOpen(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--color-border)] text-[.67rem] font-semibold text-[var(--color-brand)]"><Mail size={15} /> Enviar por correo</button>
        </div>
      </>} />
    {emailOpen && <QuoteEmailDialog quote={quote} onClose={() => setEmailOpen(false)} />}
  </section>;
}

function QuoteEmailDialog({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const [emails, setEmails] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    quoteRecipient(quote.guid, controller.signal)
      .then(({ email }) => { if (!controller.signal.aborted) setEmails([email?.trim() || ""]); })
      .catch(() => {
        if (controller.signal.aborted) return;
        setEmails([quote.contenido.receiver?.email || ""]);
        setError("No se pudo consultar el correo actual. Verifica el destinatario antes de enviar.");
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [quote]);

  return <dialog ref={node => { if (node && !node.open) node.showModal(); }} onCancel={event => { event.preventDefault(); if (!sending) onClose(); }} aria-labelledby="quote-email-title" className="m-auto max-h-[85vh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-2xl border border-[var(--color-border)] bg-white p-6 shadow-xl backdrop:bg-black/40">
    <form className="grid gap-4" onSubmit={async event => {
      event.preventDefault();
      if (loading || sending || !emails.length) return;
      setSending(true);
      setError("");
      try {
        await emailQuote(quote.guid, emails.map(value => value.trim()));
        toast.success("Cotización enviada por correo.");
        onClose();
      } catch (err) { setError(err instanceof Error ? err.message : "No se pudo enviar la cotización."); }
      finally { setSending(false); }
    }}>
      <div><h2 id="quote-email-title" className="text-xl font-semibold">Enviar cotización</h2><p className="mt-1 text-sm text-[var(--color-muted)]">Se adjuntará el PDF. Estos destinatarios no modifican los datos del cliente.</p></div>
      {loading && <p role="status" className="text-sm">Consultando correo del cliente…</p>}
      {emails.map((value, index) => <div key={index} className="flex items-center gap-2">
        <input aria-label={`Correo del destinatario ${index + 1}`} type="email" required maxLength={254} disabled={sending} value={value} onChange={event => setEmails(current => current.map((email, i) => i === index ? event.target.value : email))} placeholder="correo@ejemplo.com" className="min-w-0 flex-1 rounded-xl border border-[var(--color-border)] p-2 text-sm" />
        <button type="button" disabled={sending} onClick={() => setEmails(current => current.filter((_, i) => i !== index))} className="text-xs text-[#b65349]" aria-label={`Quitar destinatario ${index + 1}`}>Quitar</button>
      </div>)}
      <button type="button" disabled={loading || sending || emails.length >= 10} onClick={() => setEmails(current => [...current, ""])} className="w-fit text-sm font-semibold text-[var(--color-brand)] disabled:opacity-40">+ Agregar destinatario</button>
      {error && <p role="alert" className="text-sm text-[#b65349]">{error}</p>}
      <div className="flex justify-end gap-4"><button type="button" disabled={sending} onClick={onClose}>Cancelar</button><button type="submit" disabled={loading || sending || !emails.length} className="rounded-xl bg-[var(--color-brand)] px-4 py-2 font-semibold text-white disabled:opacity-50">{sending ? "Enviando…" : "Enviar PDF"}</button></div>
    </form>
  </dialog>;
}
