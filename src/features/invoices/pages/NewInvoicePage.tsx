import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, BadgeCheck, Building2, Check, ChevronDown, Download, ExternalLink, FileCheck2, FileText, GripVertical, Mail, PackagePlus, Plus, Printer, ReceiptText, Search, Sparkles, Trash2, UserRoundPlus, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { PanelPageHeader } from "../../../shared/components/PanelPageHeader";
import { getFiscalEntities, type FiscalEntity } from "../../emitters/services/emitterService";
import { getSatRegimenesFiscales, type SatRegimenFiscal } from "../../emitters/services/satRegimenFiscalService";
import { searchSatProducts, type SatProduct } from "../services/satProductService";
import { getInvoiceSatCatalogs, type SatInvoiceCatalogs } from "../services/satCatalogService";
import { saveQuote, type Quote } from "../services/quoteService";
import { createReceiver, searchReceivers, type Receiver } from "../services/receiverService";
import { downloadStampedPdf, downloadStampedXml, pdfDataUrl, stampInvoice, type StampInvoicePayload, type StampInvoiceResult } from "../services/invoiceStampService";

interface NewInvoicePageProps { onBack: () => void; onQuoteSaved: () => void; source?: { quote: Quote; bill: boolean }; }
export interface InvoiceItem { id: string; internalCode: string; description: string; satCode: string; satName: string; unitCode: string; quantity: number; unitPrice: number; taxRate: number; taxObject: string; discount: number; discountType: "amount" | "percent"; }
const emptyItem = (): InvoiceItem => ({ id: crypto.randomUUID(), internalCode: "", description: "", satCode: "01010101", satName: "NO EXISTE EN EL CATÁLOGO", unitCode: "E48", quantity: 1, unitPrice: 0, taxRate: 16, taxObject: "02", discount: 0, discountType: "percent" });
const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const initials = (value: string) => value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const itemBase = (item: InvoiceItem) => item.quantity * item.unitPrice;
const itemDiscount = (item: InvoiceItem) => Math.min(itemBase(item), item.discountType === "percent" ? itemBase(item) * Math.min(item.discount, 100) / 100 : item.discount);
const itemNet = (item: InvoiceItem) => Math.max(0, itemBase(item) - itemDiscount(item));
const itemTax = (item: InvoiceItem) => item.taxObject === "02" ? itemNet(item) * item.taxRate / 100 : 0;
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const emptyCatalogs: SatInvoiceCatalogs = { unidades: [], usosCfdi: [], formasPago: [], metodosPago: [] };
const catalogOptions = (items: { clave: string; descripcion: string }[]) => items.map((item) => [item.clave, `${item.clave} · ${item.descripcion}`]);

export function NewInvoicePage({ onBack, onQuoteSaved, source }: NewInvoicePageProps) {
  const [issuers, setIssuers] = useState<FiscalEntity[]>([]);
  const [issuerGuid, setIssuerGuid] = useState(source?.quote.emisorGuid ?? "");
  const [issuerOpen, setIssuerOpen] = useState(false);
  const [receiver, setReceiver] = useState<Receiver | undefined>(source?.quote.contenido.receiver);
  const [receiverQuery, setReceiverQuery] = useState("");
  const [receiverOpen, setReceiverOpen] = useState(false);
  const [receiverResults, setReceiverResults] = useState<Receiver[]>([]);
  const [receiversLoading, setReceiversLoading] = useState(false);
  const [manualReceiver, setManualReceiver] = useState(false);
  const [conceptModalOpen, setConceptModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InvoiceItem>();
  const [items, setItems] = useState<InvoiceItem[]>(() => source?.quote.contenido.items.map(item => ({ ...item, id: crypto.randomUUID() })) ?? []);
  const [reviewing, setReviewing] = useState(false);
  const [stampResult, setStampResult] = useState<StampInvoiceResult>();
  const [folioInterno] = useState(() => `WEB-${Date.now().toString(36).toUpperCase()}`);
  const [quoteOptionsOpen, setQuoteOptionsOpen] = useState(false);
  const [vigencia, setVigencia] = useState("");
  const [tiempoEntrega, setTiempoEntrega] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [satCatalogs, setSatCatalogs] = useState<SatInvoiceCatalogs>(emptyCatalogs);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    const controller = new AbortController();
    getFiscalEntities(controller.signal)
      .then((entities) => { setIssuers(entities); setIssuerGuid((current) => current || entities[0]?.guid || ""); })
      .catch((error: unknown) => { if (!(error instanceof Error && error.name === "AbortError")) toast.error(error instanceof Error ? error.message : "No fue posible cargar los emisores."); });
    getInvoiceSatCatalogs(controller.signal)
      .then(setSatCatalogs)
      .catch((error: unknown) => { if (!(error instanceof Error && error.name === "AbortError")) toast.error(error instanceof Error ? error.message : "No fue posible cargar los catálogos del SAT."); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setReceiversLoading(true);
      searchReceivers(receiverQuery, controller.signal)
        .then(setReceiverResults)
        .catch((error: unknown) => {
          if (!(error instanceof Error && error.name === "AbortError"))
            toast.error(error instanceof Error ? error.message : "No fue posible cargar los clientes.");
        })
        .finally(() => { if (!controller.signal.aborted) setReceiversLoading(false); });
    }, 250);
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, [receiverQuery]);

  const issuer = issuers.find((entity) => entity.guid === issuerGuid);
  const totals = useMemo(() => {
    const gross = items.reduce((sum, item) => sum + itemBase(item), 0);
    const discounts = items.reduce((sum, item) => sum + itemDiscount(item), 0);
    const subtotal = gross - discounts;
    const taxes = items.reduce((sum, item) => sum + itemTax(item), 0);
    return { gross, discounts, subtotal, taxes, total: subtotal + taxes };
  }, [items]);
  const selectReceiver = (selected: Receiver) => { setReceiver(selected); setReceiverQuery(""); setReceiverOpen(false); setManualReceiver(false); };
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setItems((current) => arrayMove(current, current.findIndex((item) => item.id === active.id), current.findIndex((item) => item.id === over.id)));
  };
  const reviewInvoice = () => {
    if (!issuer) return toast.warning("Selecciona el emisor de la factura.");
    if (!receiver) return toast.warning("Selecciona o captura los datos del cliente.");
    if (!items.length) return toast.warning("Agrega al menos un producto o servicio.");
    setReviewing(true);
  };

  const saveDraft = async () => {
    if (!issuer || !receiver || !items.length) return toast.warning("Selecciona el emisor, el cliente y agrega al menos un concepto.");
    setSavingDraft(true);
    try {
      await saveQuote({ emisorGuid: issuer.guid, receptorNombre: receiver.name, receptorRfc: receiver.rfc, contenido: { receiver, items, vigencia, tiempoEntrega: tiempoEntrega.trim() } });
      toast.success("Cotización generada.");
      onQuoteSaved();
    } catch (error) { toast.error(error instanceof Error ? error.message : "No fue posible generar la cotización."); }
    finally { setSavingDraft(false); }
  };

  if (stampResult && issuer && receiver) return <StampedInvoicePage issuer={issuer} receiver={receiver} totals={totals} folioInterno={stampResult.folio ?? folioInterno} result={stampResult} onBack={onBack} />;
  if (reviewing && issuer && receiver) return <InvoiceReviewPage issuer={issuer} receiver={receiver} items={items} totals={totals} satCatalogs={satCatalogs} folioInterno={folioInterno} onBack={() => setReviewing(false)} onCancel={onBack} onStamped={setStampResult} cotizacionGuid={source?.bill ? source.quote.guid : undefined} />;

  return <div className="invoice-editor mx-auto w-full max-w-[88rem] pb-24">
    {quoteOptionsOpen && <dialog ref={node => { if (node && !node.open) node.showModal(); }} onCancel={event => { event.preventDefault(); if (!savingDraft) setQuoteOptionsOpen(false); }} aria-labelledby="quote-options-title" className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-[var(--color-border)] bg-white p-6 shadow-xl backdrop:bg-black/40">
      <form onSubmit={event => { event.preventDefault(); if (!savingDraft) void saveDraft(); }} className="grid gap-4">
        <div><p className="section-kicker">Condiciones comerciales</p><h2 id="quote-options-title" className="mt-1 text-xl font-semibold">Generar cotización</h2><p className="mt-1 text-sm text-[var(--color-muted)]">Puedes añadir estos datos al PDF o dejarlos en blanco.</p></div>
        <label className="grid gap-1 text-sm">Vigencia (opcional)<input type="date" value={vigencia} onChange={event => setVigencia(event.target.value)} className="rounded-xl border border-[var(--color-border)] p-2" /></label>
        <label className="grid gap-1 text-sm">Tiempo de entrega (opcional)<input value={tiempoEntrega} maxLength={160} onChange={event => setTiempoEntrega(event.target.value)} placeholder="Ej. 8 días hábiles" className="rounded-xl border border-[var(--color-border)] p-2" /></label>
        <div className="flex justify-end gap-3"><button type="button" disabled={savingDraft} onClick={() => setQuoteOptionsOpen(false)}>Cancelar</button><button type="submit" disabled={savingDraft} className="rounded-xl bg-[var(--color-accent)] px-4 py-2 font-semibold disabled:opacity-60">{savingDraft ? "Generando…" : "Generar cotización"}</button></div>
      </form>
    </dialog>}
    <PanelPageHeader eyebrow="Operación fiscal" title="Nueva factura" description="Selecciona emisor y receptor, agrega los conceptos y continúa a la revisión fiscal." onBack={onBack} backLabel="Volver a comprobantes" />

    <section className="mt-5 rounded-2xl border border-[var(--color-border)] bg-white shadow-[0_6px_22px_rgba(20,59,53,.035)]">
      <header className="border-b border-[var(--color-border)] px-5 py-4"><p className="section-kicker">01 · Participantes</p><h3 className="mt-1 font-display text-lg font-semibold tracking-[-.025em]">Emisor y receptor</h3></header>
      <div className="grid gap-4 p-4 lg:grid-cols-2 lg:p-5">
        <div className="relative rounded-2xl border border-[var(--color-brand)]/15 bg-[linear-gradient(115deg,rgba(223,248,239,.72),rgba(255,255,255,.98))] p-4">
          <div className="flex items-center gap-3"><Avatar value={issuer?.nombreComercial || issuer?.razonSocial} fallback={<Building2 size={18} />} /><div className="min-w-0 flex-1"><p className="section-kicker">Emisor</p><strong className="mt-1 block truncate text-sm">{issuer?.nombreComercial || issuer?.razonSocial || "Selecciona una entidad fiscal"}</strong><p className="mt-1 truncate text-[.61rem] text-[var(--color-muted)]">{issuer ? `RFC ${issuer.rfc} · C.P. ${issuer.codigoPostal}` : "No hay un emisor seleccionado"}</p></div><button type="button" onClick={() => setIssuerOpen((current) => !current)} className="selector-button"><span className="hidden sm:inline">Cambiar</span><ChevronDown size={14} className={issuerOpen ? "rotate-180" : ""} /></button></div>
          {issuerOpen && <div className="picker-menu">{issuers.length === 0 && <p className="px-3 py-5 text-center text-[.65rem] text-[var(--color-muted)]">No hay emisores disponibles.</p>}{issuers.map((entity) => <button key={entity.guid} type="button" onClick={() => { setIssuerGuid(entity.guid); setIssuerOpen(false); }} className={`picker-option ${entity.guid === issuerGuid ? "bg-[var(--color-success-soft)]" : "hover:bg-[var(--color-paper)]"}`}><Avatar value={entity.nombreComercial || entity.razonSocial} small /><span className="min-w-0 flex-1"><strong className="block truncate text-[.68rem]">{entity.nombreComercial || entity.razonSocial}</strong><small className="mt-0.5 block truncate text-[.58rem] text-[var(--color-muted)]">{entity.razonSocial} · {entity.rfc}</small></span>{entity.guid === issuerGuid && <Check size={15} className="text-[var(--color-success)]" />}</button>)}</div>}
        </div>
        <div className="relative rounded-2xl border border-[var(--color-border)] bg-[var(--color-paper)]/45 p-4">
          {receiver ? <div className="flex items-center gap-3"><Avatar value={receiver.name} /><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><p className="section-kicker">Receptor</p><BadgeCheck size={13} className="text-[var(--color-success)]" /></div><strong className="mt-1 block truncate text-sm">{receiver.name}</strong><p className="mt-1 truncate text-[.61rem] text-[var(--color-muted)]">RFC {receiver.rfc} · C.P. {receiver.postalCode}</p></div><button type="button" onClick={() => setReceiver(undefined)} className="selector-button">Cambiar</button></div> : <><p className="section-kicker">Receptor</p><div className="mt-2 flex gap-2"><label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 focus-within:border-[var(--color-brand)]"><Search size={14} className="text-[var(--color-muted)]" /><input value={receiverQuery} onFocus={() => setReceiverOpen(true)} onChange={(event) => { setReceiverQuery(event.target.value); setReceiverOpen(true); }} className="min-w-0 flex-1 border-0 bg-transparent text-[.67rem] outline-none" placeholder="Nombre, RFC o correo..." /></label><button type="button" onClick={() => { setManualReceiver(true); setReceiverOpen(false); }} className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--color-brand)] text-white" title="Capturar cliente"><UserRoundPlus size={16} /></button></div></>}
          {!receiver && receiverOpen && <div className="picker-menu"><div className="flex items-center justify-between px-3 py-2"><span className="text-[.55rem] font-semibold uppercase tracking-[.1em] text-[var(--color-muted)]">{receiversLoading ? "Buscando clientes…" : `${receiverResults.length} clientes`}</span><button type="button" onClick={() => setReceiverOpen(false)}><X size={14} /></button></div>{!receiversLoading && receiverResults.length === 0 && <p className="px-4 py-6 text-center text-[.63rem] text-[var(--color-muted)]">No encontramos clientes en la cartera de tu red comercial.</p>}{receiverResults.map((item) => <button key={item.id} type="button" onClick={() => selectReceiver(item)} className="picker-option hover:bg-[var(--color-paper)]"><Avatar value={item.name} small /><span className="min-w-0 flex-1"><strong className="block truncate text-[.68rem]">{item.name}</strong><small className="mt-0.5 block truncate text-[.58rem] text-[var(--color-muted)]">RFC {item.rfc}</small></span><span className="text-[.58rem] font-semibold text-[var(--color-success)]">Usar</span></button>)}</div>}
        </div>
      </div>
    </section>
    {manualReceiver && <div className="mt-4"><ManualReceiverForm onCancel={() => setManualReceiver(false)} onSave={(created) => { setReceiverResults((current) => [created, ...current.filter((item) => item.id !== created.id)]); selectReceiver(created); }} /></div>}

    <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <section className="rounded-2xl border border-[var(--color-border)] bg-white shadow-[0_6px_22px_rgba(20,59,53,.035)]">
        <header className="flex flex-col gap-3 border-b border-[var(--color-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="section-kicker">02 · Conceptos</p><h3 className="mt-1 font-display text-lg font-semibold tracking-[-.025em]">Productos y servicios</h3><p className="mt-1 text-[.63rem] text-[var(--color-muted)]">Arrastra los conceptos para definir el orden en que aparecerán en la factura.</p></div><button type="button" onClick={() => setConceptModalOpen(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-4 text-[.68rem] font-bold text-[var(--color-brand-deep)] shadow-[0_7px_18px_rgba(247,183,51,.2)] transition hover:-translate-y-0.5"><PackagePlus size={16} /> Agregar concepto</button></header>
        {items.length === 0 ? <button type="button" onClick={() => setConceptModalOpen(true)} className="m-5 flex w-[calc(100%-2.5rem)] flex-col items-center rounded-2xl border border-dashed border-[var(--color-brand)]/25 bg-[var(--color-paper)]/35 px-6 py-10 text-center"><span className="grid size-12 place-items-center rounded-2xl bg-[var(--color-success-soft)] text-[var(--color-success)]"><Plus size={20} /></span><strong className="mt-3 text-sm">Agrega el primer producto o servicio</strong><span className="mt-1 text-[.63rem] text-[var(--color-muted)]">Cada alta limpiará el formulario para continuar capturando.</span></button> : <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}><SortableContext items={items.map((item) => item.id)} strategy={verticalListSortingStrategy}><div className="divide-y divide-[var(--color-border)]">{items.map((item, index) => <ConceptRowHierarchy key={item.id} item={item} index={index} onEdit={() => { setEditingItem(item); setConceptModalOpen(true); }} onDelete={() => setItems((current) => current.filter((currentItem) => currentItem.id !== item.id))} />)}</div></SortableContext></DndContext>}
      </section>
      <InvoiceSummary itemsCount={items.length} totals={totals} />
    </div>

    <footer className="dashboard-action-bar border-t border-[var(--color-border)] bg-white/95 px-5 py-3 backdrop-blur sm:px-7"><div className="mx-auto flex max-w-[88rem] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center justify-between gap-4"><button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-[.67rem] font-semibold text-[var(--color-muted)] hover:text-[var(--color-brand)]"><ArrowLeft size={15} /> Cancelar captura</button></div><div className="flex gap-2"><button type="button" onClick={() => { if (!issuer || !receiver || !items.length) { toast.warning("Selecciona el emisor, el cliente y agrega al menos un concepto."); return; } setQuoteOptionsOpen(true); }} disabled={savingDraft} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--color-paper)] px-5 text-[.67rem] font-semibold text-[var(--color-brand)] disabled:opacity-60 sm:flex-none"><FileText size={15} /> {savingDraft ? "Generando…" : "Generar Cotización"}</button><button type="button" onClick={reviewInvoice} className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] px-6 text-[.67rem] font-bold text-[var(--color-brand-deep)] shadow-[0_8px_20px_rgba(247,183,51,.22)] sm:flex-none"><FileCheck2 size={16} /> Revisar y timbrar</button></div></div></footer>
    {conceptModalOpen && <ConceptEditorModalV2 initialItem={editingItem} unitOptions={catalogOptions(satCatalogs.unidades)} onSave={(item) => { setItems((current) => editingItem ? current.map((existing) => existing.id === item.id ? item : existing) : [...current, item]); setEditingItem(undefined); }} onClose={() => { setConceptModalOpen(false); setEditingItem(undefined); }} />}
  </div>;
}

function ConceptEditorModalV2({ initialItem, unitOptions, onSave, onClose }: { initialItem?: InvoiceItem; unitOptions: string[][]; onSave: (item: InvoiceItem) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<InvoiceItem>(() => initialItem ? { ...initialItem } : emptyItem());
  const [catalogOpen, setCatalogOpen] = useState(false);
  const update = <K extends keyof InvoiceItem>(field: K, value: InvoiceItem[K]) => setDraft((current) => ({ ...current, [field]: value }));
  const submit = (event: FormEvent) => { event.preventDefault(); if (!draft.description.trim() || draft.quantity <= 0 || draft.unitPrice <= 0) return toast.warning("Completa descripción, cantidad y precio."); onSave(draft); if (initialItem) return onClose(); setDraft(emptyItem()); toast.success("Concepto agregado. Puedes capturar el siguiente."); };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--color-brand-deep)]/65 p-4 backdrop-blur-sm"><form onSubmit={submit} className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[1.5rem] bg-white shadow-2xl"><header className="sticky top-0 z-10 flex justify-between border-b border-[var(--color-border)] bg-white px-6 py-5"><div><p className="section-kicker">{initialItem ? "Editar concepto" : "Nuevo concepto"}</p><h2 className="mt-1 font-display text-xl font-semibold">Producto o servicio</h2></div><button type="button" onClick={onClose}><X size={18} /></button></header><div className="space-y-4 p-6"><div className="grid gap-4 sm:grid-cols-2"><Field label="Clave interna" value={draft.internalCode} onChange={(value) => update("internalCode", value)} autoFocus /><label><span className="field-label">Producto o servicio SAT</span><button type="button" onClick={() => setCatalogOpen(true)} className="flex h-10 w-full items-center gap-2 rounded-xl border border-[var(--color-border)] px-3 text-left"><Search size={15} /><span className="truncate text-[.67rem]">{draft.satCode} · {draft.satName}</span></button></label></div><label><span className="field-label">Descripción</span><textarea value={draft.description} onChange={(event) => update("description", event.target.value)} rows={4} className="w-full resize-y rounded-xl border border-[var(--color-border)] px-3 py-2 text-[.68rem] leading-5 outline-none" /></label><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><NumberField label="Cantidad" value={draft.quantity} onChange={(value) => update("quantity", value)} clearZeroOnFocus /><SearchableSelectField label="Unidad de medida" value={draft.unitCode} onChange={(value) => update("unitCode", value)} options={unitOptions} /><NumberField label="Precio unitario" value={draft.unitPrice} onChange={(value) => update("unitPrice", value)} money /><SearchableSelectField label="Tasa IVA" value={String(draft.taxRate)} onChange={(value) => update("taxRate", Number(value))} options={[["16", "16 %"], ["8", "8 %"], ["0", "0 %"]]} /><SearchableSelectField label="Objeto de impuesto" value={draft.taxObject} onChange={(value) => update("taxObject", value)} options={[["01", "01 · No objeto"], ["02", "02 · Sí objeto de impuesto"], ["03", "03 · Sí objeto, sin desglose"]]} /><DiscountField type={draft.discountType} value={draft.discount} onTypeChange={(value) => update("discountType", value)} onChange={(value) => update("discount", value)} /></div><div className="rounded-xl bg-[var(--color-paper)] px-4 py-3 text-right"><span className="text-[.56rem] uppercase text-[var(--color-muted)]">Descuento en pesos</span><strong className="ml-3 text-sm text-[#b65349]">-{currency.format(itemDiscount(draft))}</strong><span className="mx-3 text-[var(--color-border)]">|</span><span className="text-[.56rem] uppercase text-[var(--color-muted)]">Base</span><strong className="ml-3 text-sm text-[var(--color-brand)]">{currency.format(itemNet(draft))}</strong></div></div><footer className="sticky bottom-0 flex justify-between border-t border-[var(--color-border)] bg-white px-6 py-4"><button type="button" onClick={onClose} className="text-[.65rem] text-[var(--color-muted)]">Cerrar captura</button><button type="submit" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-[.67rem] font-bold"><Check size={15} /> {initialItem ? "Guardar cambios" : "Agregar concepto"}</button></footer></form>{catalogOpen && <SatProductPicker onClose={() => setCatalogOpen(false)} onSelect={(product) => { update("satCode", product.clave); update("satName", product.descripcion); setCatalogOpen(false); }} />}</div>;
}

function DiscountField({ type, value, onTypeChange, onChange }: { type: "amount" | "percent"; value: number; onTypeChange: (value: "amount" | "percent") => void; onChange: (value: number) => void }) {
  const nextType = type === "percent" ? "amount" : "percent";
  return <label className="relative block">
    <span className="field-label">Descuento</span>
    <div className="flex h-10 rounded-xl border border-[var(--color-border)] bg-white transition focus-within:border-[var(--color-brand)] focus-within:ring-2 focus-within:ring-[var(--color-brand)]/10">
      <span className="group/toggle relative flex w-14 shrink-0">
        <button type="button" onClick={() => onTypeChange(nextType)} className="flex w-full items-center justify-center gap-1 rounded-l-[.7rem] border-r border-[var(--color-border)] bg-[var(--color-paper)] text-sm font-bold text-[var(--color-brand)] transition hover:bg-[var(--color-success-soft)]" aria-label={`Cambiar descuento a ${nextType === "percent" ? "porcentaje" : "importe monetario"}`}>
          <span>{type === "percent" ? "%" : "$"}</span><span className="text-[.55rem] font-normal text-[var(--color-muted)]">↔</span>
        </button>
        <span role="tooltip" className="pointer-events-none absolute bottom-[calc(100%+.45rem)] left-0 z-40 w-max max-w-56 rounded-lg bg-[var(--color-brand-deep)] px-3 py-2 text-center text-[.58rem] font-medium leading-4 text-white opacity-0 shadow-lg transition group-hover/toggle:opacity-100 group-focus-within/toggle:opacity-100">Haz clic para usar descuento {nextType === "percent" ? "porcentual" : "monetario"}.</span>
      </span>
      <input type="number" min="0" max={type === "percent" ? 100 : undefined} step=".01" value={value} onFocus={(event) => { if (value === 0) event.currentTarget.select(); }} onChange={(event) => onChange(Number(event.target.value))} className="min-w-0 flex-1 border-0 px-3 text-[.68rem] outline-none" />
    </div>
  </label>;
}

void ConceptEditorModal;

function ConceptEditorModal({ initialItem, onSave, onClose }: { initialItem?: InvoiceItem; onSave: (item: InvoiceItem) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<InvoiceItem>(() => initialItem ? { ...initialItem } : emptyItem());
  const [catalogOpen, setCatalogOpen] = useState(false);
  const update = <K extends keyof InvoiceItem>(field: K, value: InvoiceItem[K]) => setDraft((current) => ({ ...current, [field]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.description.trim() || !draft.satCode || draft.quantity <= 0 || draft.unitPrice <= 0) return toast.warning("Completa la descripción, producto SAT, cantidad y precio.");
    onSave(draft);
    if (initialItem) { onClose(); return; }
    setDraft(emptyItem());
    toast.success("Concepto agregado. Puedes capturar el siguiente.");
  };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--color-brand-deep)]/65 p-4 backdrop-blur-sm" role="dialog" aria-modal="true"><form onSubmit={submit} className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[1.5rem] bg-white shadow-[0_30px_90px_rgba(3,35,31,.35)]"><header className="sticky top-0 z-10 flex items-start justify-between gap-5 border-b border-[var(--color-border)] bg-white px-6 py-5"><div><p className="section-kicker">{initialItem ? "Editar concepto" : "Nuevo concepto"}</p><h2 className="mt-1 font-display text-xl font-semibold">Producto o servicio</h2><p className="mt-1 text-[.63rem] text-[var(--color-muted)]">La clave SAT se selecciona desde el catálogo oficial para evitar errores de captura.</p></div><button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-xl border border-[var(--color-border)] text-[var(--color-muted)]"><X size={17} /></button></header><div className="space-y-4 p-6"><div className="grid gap-4 sm:grid-cols-2"><Field label="Clave interna" value={draft.internalCode} onChange={(value) => update("internalCode", value)} autoFocus /><label><span className="field-label">Producto o servicio SAT</span><button type="button" onClick={() => setCatalogOpen(true)} className="flex h-10 w-full items-center gap-2 rounded-xl border border-[var(--color-border)] bg-white px-3 text-left"><Search size={15} className="shrink-0 text-[var(--color-brand)]" /><span className={`min-w-0 flex-1 truncate text-[.67rem] ${draft.satCode ? "text-[var(--color-ink)]" : "text-[var(--color-muted)]"}`}>{draft.satCode ? `${draft.satCode} · ${draft.satName}` : "Buscar en el catálogo SAT"}</span></button></label></div><label><span className="field-label">Descripción</span><textarea value={draft.description} onChange={(event) => update("description", event.target.value)} rows={4} className="w-full resize-y rounded-xl border border-[var(--color-border)] px-3 py-2.5 text-[.68rem] leading-5 outline-none focus:border-[var(--color-brand)]" /></label><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><NumberField label="Cantidad" value={draft.quantity} onChange={(value) => update("quantity", value)} /><SelectField label="Unidad de medida" value={draft.unitCode} onChange={(value) => update("unitCode", value)} options={[["E48", "E48 · Unidad de servicio"], ["H87", "H87 · Pieza"], ["ACT", "ACT · Actividad"], ["ANN", "ANN · Año"]]} /><NumberField label="Precio unitario" value={draft.unitPrice} onChange={(value) => update("unitPrice", value)} money /><SelectField label="Tasa IVA" value={String(draft.taxRate)} onChange={(value) => update("taxRate", Number(value))} options={[["16", "16 %"], ["8", "8 %"], ["0", "0 %"]]} /><SelectField label="Objeto de impuesto" value={draft.taxObject} onChange={(value) => update("taxObject", value)} options={[["01", "01 · No objeto"], ["02", "02 · Sí objeto de impuesto"], ["03", "03 · Sí objeto, sin desglose"]]} /><NumberField label="Descuento" value={draft.discount} onChange={(value) => update("discount", value)} money /></div><div className="rounded-xl bg-[var(--color-paper)] px-4 py-3 text-right"><span className="text-[.56rem] uppercase tracking-[.08em] text-[var(--color-muted)]">Importe</span><strong className="ml-3 text-sm text-[var(--color-brand)]">{currency.format(Math.max(0, draft.quantity * draft.unitPrice - draft.discount))}</strong></div></div><footer className="sticky bottom-0 flex items-center justify-between border-t border-[var(--color-border)] bg-white px-6 py-4"><button type="button" onClick={onClose} className="text-[.65rem] font-semibold text-[var(--color-muted)]">Cerrar captura</button><button type="submit" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-[.67rem] font-bold text-[var(--color-brand-deep)]"><Check size={15} /> {initialItem ? "Guardar cambios" : "Agregar concepto"}</button></footer></form>{catalogOpen && <SatProductPicker onClose={() => setCatalogOpen(false)} onSelect={(product) => { update("satCode", product.clave); update("satName", product.descripcion); setCatalogOpen(false); }} />}</div>;
}

function SatProductPicker({ onSelect, onClose }: { onSelect: (product: SatProduct) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SatProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const search = async (event: FormEvent) => { event.preventDefault(); if (query.trim().length < 2) return toast.warning("Escribe al menos dos caracteres."); setLoading(true); try { setResults(await searchSatProducts(query.trim())); } catch (error) { toast.error(error instanceof Error ? error.message : "No fue posible consultar el catálogo SAT."); } finally { setLoading(false); } };
  return <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[var(--color-brand-deep)]/55 p-4"><div className="flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"><header className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4"><div><p className="section-kicker">Catálogo SAT</p><h3 className="mt-1 text-base font-semibold">Productos y servicios</h3></div><button type="button" onClick={onClose}><X size={17} /></button></header><form onSubmit={search} className="flex gap-2 border-b border-[var(--color-border)] p-4"><input value={query} onChange={(event) => setQuery(event.target.value)} autoFocus className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--color-border)] px-3 text-xs outline-none focus:border-[var(--color-brand)]" placeholder="Busca por clave o palabras de la descripción..." /><button type="submit" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-brand)] px-4 text-[.67rem] font-semibold text-white"><Search size={14} /> Buscar</button></form><div className="min-h-40 flex-1 overflow-y-auto p-2">{loading ? <p className="p-8 text-center text-xs text-[var(--color-muted)]">Consultando catálogo…</p> : results.length ? results.map((product) => <button key={product.clave} type="button" onClick={() => onSelect(product)} className="flex w-full gap-3 rounded-xl px-4 py-3 text-left hover:bg-[var(--color-paper)]"><strong className="w-20 shrink-0 text-[.68rem] text-[var(--color-brand)]">{product.clave}</strong><span className="text-[.67rem] leading-5 text-[var(--color-muted)]">{product.descripcion}</span></button>) : <p className="p-8 text-center text-xs text-[var(--color-muted)]">Busca una actividad, producto o servicio para seleccionar su clave.</p>}</div></div></div>;
}

function ConceptRowHierarchy({ item, index, onEdit, onDelete }: { item: InvoiceItem; index: number; onEdit: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const details = [
    ["Cantidad", `${item.quantity} ${item.unitCode}`],
    ["Precio unitario", currency.format(item.unitPrice)],
    ["IVA", `${item.taxRate}%`],
    ["Descuento", itemDiscount(item) > 0 ? `${item.discountType === "percent" ? `${item.discount}% · ` : ""}${currency.format(itemDiscount(item))}` : currency.format(0)],
  ];
  return <article ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`relative bg-white px-5 py-4 transition ${isDragging ? "z-10 rounded-xl shadow-xl" : ""}`}><div className="flex items-start gap-3"><button type="button" className="mt-1 grid size-9 shrink-0 touch-none place-items-center rounded-xl bg-[var(--color-paper)] text-[var(--color-muted)] hover:text-[var(--color-brand)]" aria-label={`Ordenar concepto ${index + 1}`} {...attributes} {...listeners}><GripVertical size={17} /></button><span className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--color-success-soft)] text-[.65rem] font-bold text-[var(--color-success)]">{String(index + 1).padStart(2, "0")}</span><button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left"><div className="flex flex-wrap items-center gap-2"><span className="rounded-md bg-[var(--color-paper)] px-2 py-1 text-[.59rem] font-semibold text-[var(--color-brand)]">INTERNA · {item.internalCode || "SIN CLAVE"}</span><span className="rounded-md bg-[var(--color-success-soft)] px-2 py-1 text-[.59rem] font-semibold text-[var(--color-success)]">SAT · {item.satCode}</span></div><strong className="mt-2 block whitespace-normal break-words text-[.8rem] leading-5 text-[var(--color-ink)]">{item.description}</strong><p className="mt-1 whitespace-normal break-words text-[.65rem] leading-5 text-[var(--color-muted)]">{item.satCode} · {item.satName}</p><div className="mt-3 flex flex-wrap gap-x-7 gap-y-2 border-t border-[var(--color-border)]/70 pt-3">{details.map(([label, value]) => <span key={label}><small className="mr-2 text-[.54rem] font-semibold uppercase tracking-[.06em] text-[var(--color-muted)]">{label}</small><b className={`text-[.68rem] font-semibold ${label === "Descuento" && itemDiscount(item) > 0 ? "text-[#b65349]" : "text-[var(--color-brand)]"}`}>{value}</b></span>)}</div></button><div className="shrink-0 text-right"><small className="block text-[.54rem] font-semibold uppercase tracking-[.07em] text-[var(--color-muted)]">Total</small><strong className="mt-1 block text-sm font-bold text-[var(--color-brand)]">{currency.format(itemNet(item) + itemTax(item))}</strong><button type="button" onClick={onDelete} className="ml-auto mt-3 grid size-8 place-items-center rounded-lg text-[#b65349] hover:bg-[#fff0ee]" aria-label={`Eliminar concepto ${index + 1}`}><Trash2 size={15} /></button></div></div></article>;
}

void ReadableConceptRow;

function ReadableConceptRow({ item, index, onEdit, onDelete }: { item: InvoiceItem; index: number; onEdit: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const facts = [
    ["Clave interna", item.internalCode || "Sin clave"],
    ["Clave SAT", item.satCode],
    ["Cantidad", `${item.quantity} ${item.unitCode}`],
    ["Precio unitario", currency.format(item.unitPrice)],
    ["IVA", `${item.taxRate}%`],
    ["Descuento", itemDiscount(item) > 0 ? `${item.discountType === "percent" ? `${item.discount}% · ` : ""}${currency.format(itemDiscount(item))}` : currency.format(0)],
  ];
  return <article ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`relative bg-white px-5 py-4 transition ${isDragging ? "z-10 rounded-xl shadow-xl" : ""}`}><div className="flex items-start gap-3"><button type="button" className="mt-1 grid size-9 shrink-0 touch-none place-items-center rounded-xl bg-[var(--color-paper)] text-[var(--color-muted)] hover:text-[var(--color-brand)]" aria-label={`Ordenar concepto ${index + 1}`} {...attributes} {...listeners}><GripVertical size={17} /></button><span className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--color-success-soft)] text-[.65rem] font-bold text-[var(--color-success)]">{String(index + 1).padStart(2, "0")}</span><button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left"><strong className="block whitespace-normal break-words text-[.78rem] leading-5 text-[var(--color-ink)]">{item.description}</strong><p className="mt-1 whitespace-normal break-words text-[.64rem] leading-5 text-[var(--color-muted)]">{item.satName}</p><div className="mt-3 grid gap-x-5 gap-y-2 sm:grid-cols-3 xl:grid-cols-6">{facts.map(([label, value]) => <span key={label} className="min-w-0"><small className="block text-[.54rem] font-semibold uppercase tracking-[.07em] text-[var(--color-muted)]">{label}</small><b className={`mt-0.5 block break-words text-[.68rem] font-semibold ${label === "Descuento" && itemDiscount(item) > 0 ? "text-[#b65349]" : "text-[var(--color-brand)]"}`}>{value}</b></span>)}</div></button><div className="shrink-0 text-right"><small className="block text-[.54rem] font-semibold uppercase tracking-[.07em] text-[var(--color-muted)]">Total</small><strong className="mt-1 block text-sm font-bold text-[var(--color-brand)]">{currency.format(itemNet(item) + itemTax(item))}</strong><button type="button" onClick={onDelete} className="ml-auto mt-3 grid size-8 place-items-center rounded-lg text-[#b65349] hover:bg-[#fff0ee]" aria-label={`Eliminar concepto ${index + 1}`}><Trash2 size={15} /></button></div></div></article>;
}

void SortableConceptRow;

function SortableConceptRow({ item, index, onEdit, onDelete }: { item: InvoiceItem; index: number; onEdit: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex items-start gap-3 bg-white px-5 py-4 ${isDragging ? "relative z-10 shadow-xl" : ""}`}><button type="button" className="mt-0.5 grid size-8 shrink-0 touch-none place-items-center rounded-lg bg-[var(--color-paper)] text-[var(--color-muted)]" aria-label={`Ordenar concepto ${index + 1}`} {...attributes} {...listeners}><GripVertical size={16} /></button><span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--color-success-soft)] text-[.6rem] font-bold text-[var(--color-success)]">{String(index + 1).padStart(2, "0")}</span><button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left"><strong className="block whitespace-normal break-words text-[.7rem] leading-5">{item.description}</strong><p className="mt-1 whitespace-normal break-words text-[.58rem] leading-4 text-[var(--color-muted)]">{item.internalCode && `${item.internalCode} · `}{item.satCode} · {item.satName} · {item.quantity} × {currency.format(item.unitPrice)} · IVA {item.taxRate}%{item.discount > 0 && ` · Desc. ${currency.format(item.discount)}`}</p></button><strong className="pt-1 text-[.7rem] text-[var(--color-brand)]">{currency.format(Math.max(0, item.quantity * item.unitPrice - item.discount) * (1 + item.taxRate / 100))}</strong><button type="button" onClick={onDelete} className="grid size-8 shrink-0 place-items-center rounded-lg text-[#b65349] hover:bg-[#fff0ee]"><Trash2 size={14} /></button></div>;
}

function InvoiceReviewPage({ issuer, receiver, items, totals, satCatalogs, folioInterno, onBack, onCancel, onStamped, cotizacionGuid }: { cotizacionGuid?: string; issuer: FiscalEntity; receiver: Receiver; items: InvoiceItem[]; totals: { gross: number; discounts: number; subtotal: number; taxes: number; total: number }; satCatalogs: SatInvoiceCatalogs; folioInterno: string; onBack: () => void; onCancel: () => void; onStamped: (result: StampInvoiceResult) => void }) {
  const [cfdiUse, setCfdiUse] = useState("G03");
  const [paymentMethod, setPaymentMethod] = useState("PUE");
  const [paymentForm, setPaymentForm] = useState("03");
  const [notes, setNotes] = useState("");
  const [stamping, setStamping] = useState(false);
  const handleStamp = async () => {
    const issuerRegimeCode = issuer.satRegimenFiscalClave?.trim();
    const issuerRegimeName = issuer.satRegimenFiscalNombre?.trim();
    const use = satCatalogs.usosCfdi.find((item) => item.clave === cfdiUse);
    const method = satCatalogs.metodosPago.find((item) => item.clave === paymentMethod);
    const form = satCatalogs.formasPago.find((item) => item.clave === paymentForm);
    if (!issuerRegimeCode || !issuerRegimeName) return toast.warning("El emisor no tiene un régimen fiscal configurado.");
    if (!receiver.regimeCode || !receiver.regimeName) return toast.warning("El receptor no tiene un régimen fiscal configurado.");
    if (!use || !method || !form) return toast.warning("Completa los datos fiscales antes de timbrar.");

    const conceptos: StampInvoicePayload["conceptos"] = items.map((item) => {
      const importe = roundMoney(itemBase(item));
      const descuento = roundMoney(itemDiscount(item));
      const base = roundMoney(itemNet(item));
      const impuesto = roundMoney(itemTax(item));
      const unit = satCatalogs.unidades.find((catalogItem) => catalogItem.clave === item.unitCode);
      return {
        claveProdServ: item.satCode,
        noIdentificacion: item.internalCode.trim() || item.satCode,
        descripcion: item.description.trim(),
        cantidad: item.quantity,
        claveUnidad: item.unitCode,
        unidad: unit?.descripcion ?? item.unitCode,
        valorUnitario: roundMoney(item.unitPrice),
        importe,
        objetoImp: item.taxObject,
        descuento,
        impuestos: item.taxObject === "02" ? [{
          importeImpuesto: impuesto,
          baseImpuesto: base,
          impuesto: "002",
          tasaOCuota: (item.taxRate / 100).toFixed(6),
        }] : [],
      };
    });
    const payloadSubTotal = roundMoney(conceptos.reduce((sum, item) => sum + item.importe, 0));
    const payloadDiscounts = roundMoney(conceptos.reduce((sum, item) => sum + item.descuento, 0));
    const payloadTaxes = roundMoney(conceptos.flatMap((item) => item.impuestos).reduce((sum, tax) => sum + tax.importeImpuesto, 0));


    function getFechaMexicoISO() {
      const ahora = new Date();

      // Obtener partes en zona horaria de México
      const formatter = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      // "2026-12-14 21:09:00" -> "2026-12-14T21:09:00"
      const fechaLocal = formatter.format(ahora).replace(' ', 'T');

      // Para CFDI 4.0 (sin milisegundos ni Z):
      return fechaLocal;
    }
    const payload: StampInvoicePayload = {
      folioInterno,
      fecha: getFechaMexicoISO(),
      cveMetodoPago: method.clave,
      metodoPago: method.descripcion,
      cveFormaPago: form.clave,
      formaPago: form.descripcion,
      subTotal: payloadSubTotal,
      descuentos: payloadDiscounts,
      impuestos: payloadTaxes,
      retenciones: 0,
      total: roundMoney(payloadSubTotal - payloadDiscounts + payloadTaxes),
      rfcEmisor: issuer.rfc,
      emisor: issuer.razonSocial,
      cveRegimenEmisor: issuerRegimeCode,
      regimenEmisor: issuerRegimeName,
      lugarExpedicion: issuer.codigoPostal,
      rfcReceptor: receiver.rfc,
      receptor: receiver.name,
      cveRegimenReceptor: receiver.regimeCode,
      regimenReceptor: receiver.regimeName,
      domicilioFiscalReceptor: receiver.postalCode,
      cveUsoCFDI: use.clave,
      usoCFDI: use.descripcion,
      conceptos,
    };

    setStamping(true);
    try {
      const result = await stampInvoice(payload, cotizacionGuid);
      toast.success("CFDI timbrado correctamente.");
      onStamped(result);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No fue posible timbrar la factura.");
    } finally {
      setStamping(false);
    }
  };
  return <div className="invoice-editor mx-auto w-full max-w-[88rem] pb-24">
    <PanelPageHeader eyebrow="Revisión fiscal" title="Revisa y confirma tu factura" description="Valida participantes, conceptos e importes; después completa los datos fiscales para timbrar." onBack={onBack} backLabel="Volver a la captura" />
    <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-5">
        <section className="rounded-2xl border border-[var(--color-border)] bg-white p-5">
          <p className="section-kicker">Participantes</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2"><PartyReview label="Emisor" name={issuer.nombreComercial || issuer.razonSocial} detail={`RFC ${issuer.rfc} · C.P. ${issuer.codigoPostal}`} /><PartyReview label="Receptor" name={receiver.name} detail={`RFC ${receiver.rfc} · C.P. ${receiver.postalCode}`} /></div>
        </section>
        <section className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white">
          <header className="border-b border-[var(--color-border)] px-5 py-4"><p className="section-kicker">Conceptos</p><h3 className="mt-1 text-base font-semibold">{items.length} {items.length === 1 ? "concepto" : "conceptos"}</h3></header>
          <div className="divide-y divide-[var(--color-border)]">{items.map((item, index) => <div key={item.id} className="flex items-start gap-3 px-5 py-4"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--color-success-soft)] text-[.6rem] font-bold text-[var(--color-success)]">{index + 1}</span><div className="min-w-0 flex-1"><strong className="block whitespace-normal break-words text-[.7rem] leading-5">{item.description}</strong><p className="mt-1 whitespace-normal break-words text-[.58rem] leading-4 text-[var(--color-muted)]">{item.satCode} · {item.satName} · {item.quantity} × {currency.format(item.unitPrice)}</p>{itemDiscount(item) > 0 && <p className="mt-1 text-[.58rem] text-[#b65349]">Descuento: {item.discountType === "percent" ? `${item.discount}% · ` : ""}{currency.format(itemDiscount(item))}</p>}</div><strong className="text-[.7rem] text-[var(--color-brand)]">{currency.format(itemNet(item) + itemTax(item))}</strong></div>)}</div>
        </section>
      </div>
      <aside className="space-y-5 xl:sticky xl:top-20">
        <section className="rounded-2xl border border-[var(--color-border)] bg-white p-5 shadow-[0_8px_24px_rgba(20,59,53,.04)]">
          <p className="section-kicker">Datos fiscales</p>
          <div className="mt-4 space-y-4">
            <SearchableSelectField label="Uso CFDI" value={cfdiUse} onChange={setCfdiUse} options={catalogOptions(satCatalogs.usosCfdi)} />
            <SearchableSelectField label="Método de pago" value={paymentMethod} onChange={setPaymentMethod} options={catalogOptions(satCatalogs.metodosPago)} />
            <SearchableSelectField label="Forma de pago" value={paymentForm} onChange={setPaymentForm} options={catalogOptions(satCatalogs.formasPago)} />
            <label><span className="field-label">Notas</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} className="w-full resize-y rounded-xl border border-[var(--color-border)] px-3 py-2 text-[.68rem] outline-none" /></label>
          </div>
        </section>
        <div className="rounded-2xl bg-[var(--color-brand)] p-5 text-white shadow-xl"><p className="text-[.55rem] font-bold uppercase tracking-[.12em] text-[var(--color-mint)]">Totales finales</p><div className="mt-5 space-y-3 text-xs"><SummaryRow label="Importe bruto" value={currency.format(totals.gross)} /><SummaryRow label="Descuentos" value={`-${currency.format(totals.discounts)}`} /><SummaryRow label="Subtotal" value={currency.format(totals.subtotal)} /><SummaryRow label="IVA" value={currency.format(totals.taxes)} /><div className="border-t border-white/10 pt-4 text-right"><span className="block text-[.58rem] text-white/50">Total MXN</span><strong className="font-display text-2xl text-[var(--color-accent)]">{currency.format(totals.total)}</strong></div></div></div>
      </aside>
    </div>
    <footer className="dashboard-action-bar border-t border-[var(--color-border)] bg-white/95 px-5 py-3 backdrop-blur sm:px-7"><div className="mx-auto flex max-w-[88rem] items-center justify-between"><button type="button" onClick={onCancel} disabled={stamping} className="text-[.67rem] font-semibold text-[var(--color-muted)] disabled:opacity-50">Cancelar captura</button><div className="flex gap-2"><button type="button" onClick={onBack} disabled={stamping} className="h-10 rounded-xl bg-[var(--color-paper)] px-5 text-[.67rem] font-semibold text-[var(--color-brand)] disabled:opacity-50">Volver a editar</button><button type="button" onClick={handleStamp} disabled={stamping} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-6 text-[.67rem] font-bold text-[var(--color-brand-deep)] disabled:cursor-wait disabled:opacity-65"><FileCheck2 size={16} /> {stamping ? "Timbrando…" : "Timbrar factura"}</button></div></div></footer>
  </div>;
}

function StampedInvoicePage({ issuer, receiver, totals, folioInterno, result, onBack }: { issuer: FiscalEntity; receiver: Receiver; totals: { total: number }; folioInterno: string; result: StampInvoiceResult; onBack: () => void }) {
  const [zoom, setZoom] = useState(100);
  const pdfPath = pdfDataUrl(result);
  const pdfUrl = pdfPath ? `${pdfPath}#toolbar=0&navpanes=0&zoom=${zoom}` : "";
  const printPdf = () => {
    if (!pdfPath) return toast.warning("El PDF del comprobante no está disponible.");
    const win = window.open(pdfPath, "_blank", "noopener,noreferrer");
    if (!win) toast.warning("Permite ventanas emergentes para imprimir el PDF.");
  };
  return <div className="mx-auto w-full max-w-[92rem] pb-8">
    <PanelPageHeader eyebrow="CFDI timbrado" title="Factura emitida correctamente" description="El comprobante quedó disponible para consulta, descarga y envío." onBack={onBack} backLabel="Volver a comprobantes" action={<span className="inline-flex items-center gap-2 rounded-full bg-[var(--color-success-soft)] px-4 py-2 text-[.64rem] font-bold text-[var(--color-success)]"><BadgeCheck size={15} /> Vigente</span>} />
    <section className="mt-5 overflow-hidden rounded-[1.5rem] border border-[var(--color-border)] bg-white shadow-[0_14px_45px_rgba(16,68,60,.08)]">
      <div className="grid lg:grid-cols-[21rem_minmax(0,1fr)]">
        <aside className="border-b border-[var(--color-border)] p-5 lg:border-b-0 lg:border-r">
          <div className="rounded-2xl bg-[linear-gradient(145deg,var(--color-brand),var(--color-brand-deep))] p-5 text-white">
            <span className="grid size-11 place-items-center rounded-xl bg-white/10 text-[var(--color-mint)]"><FileCheck2 size={21} /></span>
            <p className="mt-5 text-[.55rem] font-bold uppercase tracking-[.14em] text-[var(--color-mint)]">Folio fiscal</p>
            <strong className="mt-2 block break-all text-xs leading-5">{result.uuid}</strong>
            <div className="mt-5 border-t border-white/10 pt-4"><span className="text-[.58rem] text-white/55">Total del CFDI</span><strong className="mt-1 block font-display text-2xl text-[var(--color-accent)]">{currency.format(totals.total)}</strong></div>
          </div>
          <div className="mt-5 space-y-3">
            <PartyReview label="Emisor" name={issuer.nombreComercial || issuer.razonSocial} detail={`RFC ${issuer.rfc}`} />
            <PartyReview label="Receptor" name={receiver.name} detail={`RFC ${receiver.rfc}`} />
          </div>
          <div className="mt-5 grid gap-2">
            <button type="button" onClick={() => { try { downloadStampedPdf(result, folioInterno); } catch (error) { toast.error(error instanceof Error ? error.message : "El PDF no está disponible."); } }} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[var(--color-accent)] text-[.67rem] font-bold text-[var(--color-brand-deep)]"><Download size={15} /> Descargar PDF</button>
            <button type="button" onClick={() => downloadStampedXml(result, folioInterno)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--color-border)] text-[.67rem] font-semibold text-[var(--color-brand)]"><FileText size={15} /> Descargar XML</button>
            <button type="button" onClick={() => toast.success(`Comprobante preparado para enviarse a ${receiver.email || "correo del receptor"}.`)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-[var(--color-border)] text-[.67rem] font-semibold text-[var(--color-brand)]"><Mail size={15} /> Enviar por correo</button>
          </div>
        </aside>
        <div className="min-w-0 bg-[var(--color-paper)]/55">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] bg-white px-5 py-3">
            <div><p className="section-kicker">Vista previa</p><strong className="mt-1 block text-xs">Representación impresa del CFDI</strong></div>
            <div className="flex items-center gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1">
              <button type="button" onClick={() => setZoom((value) => Math.max(50, value - 10))} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Alejar"><ZoomOut size={15} /></button>
              <span className="w-12 text-center text-[.6rem] font-semibold text-[var(--color-muted)]">{zoom}%</span>
              <button type="button" onClick={() => setZoom((value) => Math.min(180, value + 10))} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Acercar"><ZoomIn size={15} /></button>
              <button type="button" onClick={printPdf} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Abrir para imprimir"><Printer size={15} /></button>
              <button type="button" onClick={printPdf} className="grid size-8 place-items-center rounded-lg hover:bg-[var(--color-paper)]" title="Abrir PDF"><ExternalLink size={15} /></button>
            </div>
          </header>
          <div className="h-[calc(100vh-15rem)] min-h-[38rem] p-4 sm:p-6">{pdfUrl ? <iframe key={pdfUrl} src={pdfUrl} title="Visor de factura timbrada" className="h-full w-full rounded-xl border border-[var(--color-border)] bg-white shadow-[0_10px_30px_rgba(12,52,47,.1)]" /> : <div className="grid h-full place-items-center rounded-xl border border-dashed border-[var(--color-border)] bg-white text-xs text-[var(--color-muted)]">El PDF no está disponible.</div>}</div>
        </div>
      </div>
    </section>
  </div>;
}

function PartyReview({ label, name, detail }: { label: string; name: string; detail: string }) { return <div className="flex items-center gap-3 rounded-xl bg-[var(--color-paper)]/60 p-4"><Avatar value={name} /><div className="min-w-0"><p className="section-kicker">{label}</p><strong className="mt-1 block truncate text-xs">{name}</strong><p className="mt-1 truncate text-[.59rem] text-[var(--color-muted)]">{detail}</p></div></div>; }

void ConceptCaptureModal;
void SortableConceptSummary;

function ConceptCaptureModal({ onAdd, onClose }: { onAdd: (item: InvoiceItem) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<InvoiceItem>(emptyItem);
  const update = <K extends keyof InvoiceItem>(field: K, value: InvoiceItem[K]) => setDraft((current) => ({ ...current, [field]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.description.trim() || !draft.satCode.trim() || draft.quantity <= 0 || draft.unitPrice <= 0) return toast.warning("Completa descripción, clave SAT, cantidad y precio.");
    onAdd(draft);
    setDraft(emptyItem());
    toast.success("Concepto agregado a la factura.");
  };
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--color-brand-deep)]/65 p-4 backdrop-blur-sm" role="dialog" aria-modal="true"><form onSubmit={submit} className="w-full max-w-2xl overflow-hidden rounded-[1.5rem] bg-white shadow-[0_30px_90px_rgba(3,35,31,.35)]"><header className="flex items-start justify-between gap-5 border-b border-[var(--color-border)] px-6 py-5"><div><p className="section-kicker">Nuevo concepto</p><h2 className="mt-1 font-display text-xl font-semibold">Producto o servicio</h2><p className="mt-1 text-[.63rem] text-[var(--color-muted)]">Agrega el concepto; el formulario quedará listo para capturar el siguiente.</p></div><button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-xl border border-[var(--color-border)] text-[var(--color-muted)]"><X size={17} /></button></header><div className="space-y-4 p-6"><Field label="Descripción" value={draft.description} onChange={(value) => update("description", value)} autoFocus /><div className="grid gap-4 sm:grid-cols-2"><Field label="Clave SAT" value={draft.satCode} onChange={(value) => update("satCode", value)} /><SelectField label="Unidad" value={draft.unitCode} onChange={(value) => update("unitCode", value)} options={[["E48", "E48 · Unidad de servicio"], ["H87", "H87 · Pieza"], ["ACT", "ACT · Actividad"]]} /><NumberField label="Cantidad" value={draft.quantity} onChange={(value) => update("quantity", value)} /><NumberField label="Precio unitario" value={draft.unitPrice} onChange={(value) => update("unitPrice", value)} money /><SelectField label="IVA" value={String(draft.taxRate)} onChange={(value) => update("taxRate", Number(value))} options={[["16", "16 %"], ["8", "8 %"], ["0", "0 %"]]} /></div><div className="rounded-xl bg-[var(--color-paper)] px-4 py-3 text-right"><span className="text-[.56rem] uppercase tracking-[.08em] text-[var(--color-muted)]">Importe del concepto</span><strong className="ml-3 text-sm text-[var(--color-brand)]">{currency.format(draft.quantity * draft.unitPrice)}</strong></div></div><footer className="flex items-center justify-between border-t border-[var(--color-border)] px-6 py-4"><button type="button" onClick={onClose} className="text-[.65rem] font-semibold text-[var(--color-muted)]">Cerrar captura</button><button type="submit" className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-[.67rem] font-bold text-[var(--color-brand-deep)]"><Plus size={15} /> Agregar concepto</button></footer></form></div>;
}

function SortableConceptSummary({ item, index, onDelete }: { item: InvoiceItem; index: number; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex items-center gap-3 bg-white px-5 py-3.5 ${isDragging ? "relative z-10 shadow-xl" : ""}`}><button type="button" className="grid size-8 shrink-0 touch-none place-items-center rounded-lg bg-[var(--color-paper)] text-[var(--color-muted)]" aria-label={`Ordenar concepto ${index + 1}`} {...attributes} {...listeners}><GripVertical size={16} /></button><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[var(--color-success-soft)] text-[.6rem] font-bold text-[var(--color-success)]">{String(index + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><strong className="block truncate text-[.7rem]">{item.description}</strong><p className="mt-1 text-[.58rem] text-[var(--color-muted)]">{item.satCode} · {item.quantity} × {currency.format(item.unitPrice)} · IVA {item.taxRate}%</p></div><strong className="text-[.7rem] text-[var(--color-brand)]">{currency.format(item.quantity * item.unitPrice * (1 + item.taxRate / 100))}</strong><button type="button" onClick={onDelete} className="grid size-8 place-items-center rounded-lg text-[#b65349] hover:bg-[#fff0ee]"><Trash2 size={14} /></button></div>;
}

function InvoiceSummary({ itemsCount, totals }: { itemsCount: number; totals: { subtotal: number; taxes: number; total: number } }) { return <aside className="xl:sticky xl:top-20"><div className="overflow-hidden rounded-[1.4rem] bg-[var(--color-brand)] text-white shadow-[0_20px_55px_rgba(9,74,66,.18)]"><header className="border-b border-white/10 px-5 py-5"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-white/10 text-[var(--color-mint)]"><ReceiptText size={18} /></span><div><p className="text-[.55rem] font-bold uppercase tracking-[.12em] text-[var(--color-mint)]">Resumen</p><h3 className="mt-1 font-display text-lg font-semibold">Nueva factura</h3></div></div></header><div className="space-y-4 px-5 py-5 text-xs"><SummaryRow label="Conceptos" value={String(itemsCount)} /><SummaryRow label="Subtotal" value={currency.format(totals.subtotal)} /><SummaryRow label="IVA trasladado" value={currency.format(totals.taxes)} /><div className="border-t border-white/10 pt-4"><div className="flex items-end justify-between"><span className="font-semibold">Total</span><strong className="font-display text-2xl font-semibold text-[var(--color-accent)]">{currency.format(totals.total)}</strong></div></div></div><div className="border-t border-white/10 bg-black/10 px-5 py-4"><div className="flex items-start gap-2.5"><Sparkles size={15} className="mt-0.5 shrink-0 text-[var(--color-accent)]" /><p className="text-[.62rem] leading-5 text-white/60">Los datos fiscales se elegirán en la siguiente pantalla de revisión.</p></div></div></div></aside>; }
function Avatar({ value, fallback, small = false }: { value?: string | null; fallback?: ReactNode; small?: boolean }) { return <span className={`grid shrink-0 place-items-center rounded-full bg-[var(--color-brand)] font-semibold text-white ${small ? "size-9 text-[.6rem]" : "size-11 text-[.68rem]"}`}>{value ? initials(value) : fallback}</span>; }

function ManualReceiverForm({ onCancel, onSave }: { onCancel: () => void; onSave: (receiver: Receiver) => void }) {
  const [name, setName] = useState(""); const [rfc, setRfc] = useState(""); const [postalCode, setPostalCode] = useState(""); const [email, setEmail] = useState("");
  const [regimes, setRegimes] = useState<SatRegimenFiscal[]>([]); const [regimeId, setRegimeId] = useState(""); const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    getSatRegimenesFiscales(controller.signal)
      .then((items) => { setRegimes(items); setRegimeId((current) => current || String(items[0]?.id ?? "")); })
      .catch((error: unknown) => { if (!(error instanceof Error && error.name === "AbortError")) toast.error(error instanceof Error ? error.message : "No fue posible cargar los regímenes fiscales."); });
    return () => controller.abort();
  }, []);
  const save = async () => {
    if (!name.trim() || !rfc.trim() || !postalCode.trim() || !regimeId) return toast.warning("Nombre, RFC, régimen fiscal y código postal son obligatorios.");
    setSaving(true);
    try {
      const created = await createReceiver({ razonSocial: name.trim(), rfc: rfc.trim().toUpperCase(), codigoPostal: postalCode.trim(), correoElectronico: email.trim() || undefined, satRegimenFiscalId: Number(regimeId) });
      toast.success("Cliente agregado a la cartera de la red comercial.");
      onSave(created);
    } catch (error) { toast.error(error instanceof Error ? error.message : "No fue posible crear el cliente."); }
    finally { setSaving(false); }
  };
  return <div className="rounded-2xl border border-[var(--color-brand)]/15 bg-[var(--color-paper)]/45 p-4"><div className="mb-4 flex items-center justify-between"><div><strong className="text-xs">Nuevo cliente</strong><p className="mt-1 text-[.6rem] text-[var(--color-muted)]">Estará disponible para todos los emisores de tu red comercial.</p></div><button type="button" onClick={onCancel}><X size={15} /></button></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"><Field label="Nombre o razón social" value={name} onChange={setName} /><Field label="RFC" value={rfc} onChange={setRfc} /><SearchableSelectField label="Régimen fiscal" value={regimeId} onChange={setRegimeId} options={regimes.map((item) => [String(item.id), `${item.clave} · ${item.nombre}`])} /><Field label="Código postal" value={postalCode} onChange={setPostalCode} /><Field label="Correo electrónico" value={email} onChange={setEmail} /></div><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={onCancel} className="px-4 py-2 text-[.65rem] text-[var(--color-muted)]">Cancelar</button><button type="button" onClick={save} disabled={saving} className="rounded-xl bg-[var(--color-brand)] px-4 py-2 text-[.65rem] font-semibold text-white disabled:opacity-60">{saving ? "Guardando…" : "Guardar y usar cliente"}</button></div></div>;
}

function Field({ label, value, onChange, autoFocus = false }: { label: string; value: string; onChange: (value: string) => void; autoFocus?: boolean }) { return <label><span className="field-label">{label}</span><input autoFocus={autoFocus} value={value} onChange={(event) => onChange(event.target.value)} className="field-control" /></label>; }
function NumberField({ label, value, onChange, money = false, clearZeroOnFocus = false }: { label: string; value: number; onChange: (value: number) => void; money?: boolean; clearZeroOnFocus?: boolean }) { return <label><span className="field-label">{label}</span><div className="flex h-10 items-center rounded-xl border border-[var(--color-border)] bg-white px-3">{money && <span className="mr-1 text-xs text-[var(--color-muted)]">$</span>}<input type="number" min="0" step={money ? ".01" : "1"} value={value} onFocus={(event) => { if (clearZeroOnFocus && value === 0) event.currentTarget.value = ""; }} onChange={(event) => onChange(Number(event.target.value))} className="min-w-0 flex-1 border-0 bg-transparent text-[.68rem] outline-none" /></div></label>; }
function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[][] }) { return <label><span className="field-label">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} className="field-control">{options.map(([optionValue, text]) => <option key={optionValue} value={optionValue}>{text}</option>)}</select></label>; }
function SearchableSelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[][] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selectedText = options.find(([optionValue]) => optionValue === value)?.[1] ?? "Selecciona una opción";
  const filteredOptions = options.filter(([optionValue, text]) => `${optionValue} ${text}`.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(() => {
    const close = (event: MouseEvent) => { if (!containerRef.current?.contains(event.target as Node)) { setOpen(false); setQuery(""); } };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return <div ref={containerRef} className="relative">
    <span className="field-label">{label}</span>
    <button type="button" onClick={() => { setOpen((current) => !current); setQuery(""); }} className={`field-control flex w-full items-center justify-between gap-2 text-left text-[.6rem] font-normal ${open ? "border-[var(--color-brand)] ring-2 ring-[var(--color-brand)]/10" : ""}`} aria-expanded={open}>
      <span className="min-w-0 flex-1 truncate">{selectedText}</span><ChevronDown size={14} className={`shrink-0 transition ${open ? "rotate-180" : ""}`} />
    </button>
    {open && <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-[var(--color-border)] bg-white shadow-[0_18px_45px_rgba(10,55,49,.16)]">
      <label className="m-2 flex h-9 items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-paper)]/45 px-3 focus-within:border-[var(--color-brand)]">
        <Search size={14} className="shrink-0 text-[var(--color-muted)]" />
        <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { setOpen(false); setQuery(""); } }} placeholder="Buscar por clave o descripción..." className="min-w-0 flex-1 border-0 bg-transparent text-[.59rem] outline-none" />
      </label>
      <div className="max-h-48 overflow-y-auto p-1.5 pt-0">
        {filteredOptions.map(([optionValue, text]) => <button key={optionValue} type="button" onClick={() => { onChange(optionValue); setOpen(false); setQuery(""); }} className={`flex min-h-7 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[.52rem] font-normal leading-3.5 tracking-[-.005em] transition ${optionValue === value ? "bg-[var(--color-success-soft)] font-medium text-[var(--color-brand)]" : "text-[var(--color-ink)]/80 hover:bg-[var(--color-paper)]"}`}><span>{text}</span>{optionValue === value && <Check size={11} className="shrink-0 text-[var(--color-success)]" />}</button>)}
        {filteredOptions.length === 0 && <p className="px-3 py-5 text-center text-[.61rem] text-[var(--color-muted)]">No encontramos coincidencias.</p>}
      </div>
    </div>}
  </div>;
}
function SummaryRow({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between gap-4"><span className="text-white/60">{label}</span><strong className="font-medium">{value}</strong></div>; }
