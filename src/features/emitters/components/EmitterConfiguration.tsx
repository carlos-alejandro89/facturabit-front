import { Building2, Check, CheckCircle2, Eye, EyeOff, FileCheck2, FileKey2, ImagePlus, KeyRound, LayoutTemplate, PencilLine, Plus, Save, ShieldCheck, Trash2, Upload, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PanelPageHeader } from "../../../shared/components/PanelPageHeader";
import type { EmitterSummary } from "./EmitterCard";
import { AddEmitterForm } from "./AddEmitterForm";
import { deleteDigitalCertificate, getDigitalCertificates, uploadDigitalCertificate, type CertificateInfo, type DigitalCertificateRecord } from "../services/certificateService";
import { CertificatePanelSkeleton } from "../../../shared/components/Skeleton";
import { issuerFolios, updateFiscalEntityVisualIdentity } from "../services/emitterService";

interface EmitterConfigurationProps {
  emitter: EmitterSummary;
  onBack: () => void;
  onUpdated: (emitter: EmitterSummary) => void;
}

export function EmitterConfiguration({ emitter, onBack, onUpdated }: EmitterConfigurationProps) {
  const [cerFile, setCerFile] = useState<File>();
  const [keyFile, setKeyFile] = useState<File>();
  const [certificatePassword, setCertificatePassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [editingFiscalData, setEditingFiscalData] = useState(false);
  const [activeSection, setActiveSection] = useState<"fiscal" | "certificate" | "identity">("fiscal");
  const [isUploadingCertificate, setIsUploadingCertificate] = useState(false);
  const [certificateInfo, setCertificateInfo] = useState<CertificateInfo>();
  const [certificates, setCertificates] = useState<DigitalCertificateRecord[]>([]);
  const [isLoadingCertificates, setIsLoadingCertificates] = useState(false);
  const [showCertificateForm, setShowCertificateForm] = useState(false);
  const [deletingCertificateId, setDeletingCertificateId] = useState<number>();
  const [nextFolios, setNextFolios] = useState<{ cfdi: number; cotizacion: number }>();
  const [folioInputs, setFolioInputs] = useState({ cfdi: "", cotizacion: "" });
  const [savingFolios, setSavingFolios] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    issuerFolios(emitter.id, undefined, controller.signal).then(setNextFolios).catch((error: Error) => {
      if (!controller.signal.aborted) toast.error(error.message);
    });
    return () => controller.abort();
  }, [emitter.id]);

  async function saveFolios(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingFolios(true);
    try {
      await issuerFolios(emitter.id, {
        cfdi: folioInputs.cfdi ? Number(folioInputs.cfdi) : null,
        cotizacion: folioInputs.cotizacion ? Number(folioInputs.cotizacion) : null,
      });
      setNextFolios(await issuerFolios(emitter.id));
      setFolioInputs({ cfdi: "", cotizacion: "" });
      toast.success("Folios actualizados.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "No se pudieron guardar los folios."); }
    finally { setSavingFolios(false); }
  }

  const [pdfTemplate, setPdfTemplate] = useState<"clasica" | "carti-verde" | "softi">(emitter.pdfTemplate || "carti-verde");
  const [logoBase64, setLogoBase64] = useState(emitter.logoBase64 ?? "");
  const [savingIdentity, setSavingIdentity] = useState(false);

  useEffect(() => {
    if (activeSection !== "certificate") return;
    const controller = new AbortController();
    let active = true;
    setIsLoadingCertificates(true);
    getDigitalCertificates(emitter.rfc, controller.signal)
      .then((items) => { if (active) setCertificates(items); })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        if (active) toast.error(error instanceof Error ? error.message : "No fue posible cargar los certificados.");
      })
      .finally(() => { if (active) setIsLoadingCertificates(false); });
    return () => { active = false; controller.abort(); };
  }, [activeSection, emitter.rfc]);

  const saveCertificate = async () => {
    if (!cerFile || !keyFile || !certificatePassword) return;
    setIsUploadingCertificate(true);
    try {
      const info = await uploadDigitalCertificate(
        emitter.rfc,
        cerFile,
        keyFile,
        certificatePassword,
      );
      setCertificateInfo(info);
      setCertificates(await getDigitalCertificates(emitter.rfc));
      setCerFile(undefined);
      setKeyFile(undefined);
      setCertificatePassword("");
      setShowCertificateForm(false);
      onUpdated({ ...emitter, certificateStatus: "Vigente" });
      toast.success("Certificado validado y guardado correctamente.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No fue posible guardar el certificado.");
    } finally {
      setIsUploadingCertificate(false);
    }
  };

  const deleteCertificate = async (certificate: DigitalCertificateRecord) => {
    if (!window.confirm(`¿Enviar el certificado ${certificate.numeroSerie} a la papelera?`)) return;
    setDeletingCertificateId(certificate.id);
    try {
      const message = await deleteDigitalCertificate(emitter.rfc, certificate.id);
      const remaining = certificates.filter((item) => item.id !== certificate.id);
      setCertificates(remaining);
      if (!remaining.some((item) => item.vigente))
        onUpdated({ ...emitter, certificateStatus: "Pendiente" });
      toast.success(message);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No fue posible eliminar el certificado.");
    } finally {
      setDeletingCertificateId(undefined);
    }
  };

  const selectLogo = (file?: File) => {
    if (!file) return;
    if (!(["image/png", "image/jpeg"].includes(file.type))) return toast.warning("Selecciona un logotipo PNG o JPG.");
    if (file.size > 2 * 1024 * 1024) return toast.warning("El logotipo no puede superar 2 MB.");
    const reader = new FileReader();
    reader.onload = () => setLogoBase64(String(reader.result ?? ""));
    reader.onerror = () => toast.error("No fue posible leer el logotipo.");
    reader.readAsDataURL(file);
  };

  const saveIdentity = async () => {
    setSavingIdentity(true);
    try {
      await updateFiscalEntityVisualIdentity(emitter.id, pdfTemplate, logoBase64 || null);
      onUpdated({ ...emitter, pdfTemplate, logoBase64: logoBase64 || undefined });
      toast.success("Plantilla y logotipo guardados correctamente.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No fue posible guardar la identidad visual.");
    } finally { setSavingIdentity(false); }
  };

  if (editingFiscalData) {
    return (
      <AddEmitterForm
        initialEmitter={emitter}
        onBack={() => setEditingFiscalData(false)}
        onCreated={(updatedEmitter) => {
          onUpdated(updatedEmitter);
          setEditingFiscalData(false);
        }}
      />
    );
  }

  return (
    <div>
      <PanelPageHeader
        eyebrow="Configuración del emisor"
        title={emitter.commercialName}
        description={`${emitter.rfc} · ${emitter.businessName}`}
        onBack={onBack}
        backLabel="Volver a emisores"
        action={<span className="inline-flex w-fit items-center gap-2 rounded-full bg-[var(--color-success-soft)]/65 px-3 py-1.5 text-[.68rem] font-medium text-[var(--color-success)]"><CheckCircle2 size={14} /> Emisor activo</span>}
      />

      <nav className="mt-5 flex w-full gap-1 rounded-xl border border-[var(--color-border)] bg-white p-1" aria-label="Configuración del emisor">
        {([
          { id: "fiscal", label: "Datos fiscales", icon: Building2 },
          { id: "certificate", label: "Certificado digital", icon: FileKey2 },
          { id: "identity", label: "Identidad visual", icon: ImagePlus },
        ] as const).map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setActiveSection(id)} className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-[.68rem] font-medium transition ${activeSection === id ? "bg-[var(--color-brand)] text-white shadow-sm" : "text-[var(--color-muted)] hover:bg-[var(--color-success-soft)]/35 hover:text-[var(--color-brand)]"}`} aria-current={activeSection === id ? "page" : undefined}>
            <Icon size={14} strokeWidth={1.7} /> <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </nav>

      <div className="mt-4 w-full">
        {activeSection === "fiscal" && (
          <section className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="grid size-9 place-items-center rounded-xl bg-[var(--color-success-soft)]/55 text-[var(--color-brand)]"><Building2 size={17} strokeWidth={1.6} /></span>
                <div><h3 className="font-display text-sm font-medium">Datos fiscales</h3><p className="mt-0.5 text-[.64rem] text-[var(--color-muted)]">Información utilizada en tus comprobantes.</p></div>
              </div>
              <button type="button" onClick={() => setEditingFiscalData(true)} className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--color-accent)] bg-[var(--color-accent)] px-3 text-[.68rem] font-medium text-[var(--color-brand-deep)] shadow-[0_4px_12px_rgba(247,183,51,.16)] transition hover:border-[var(--color-accent-hover)] hover:bg-[var(--color-accent-hover)]"><PencilLine size={14} /> Editar</button>
            </div>
            <dl className="grid gap-x-10 gap-y-5 p-5 text-[.7rem] sm:grid-cols-2 xl:grid-cols-3">
              <div className="sm:col-span-2 xl:col-span-1"><dt className="text-[var(--color-muted)]">Razón social</dt><dd className="mt-1.5 font-medium">{emitter.businessName}</dd></div>
              <div><dt className="text-[var(--color-muted)]">RFC</dt><dd className="mt-1.5 font-medium">{emitter.rfc}</dd></div>
              <div><dt className="text-[var(--color-muted)]">Domicilio fiscal</dt><dd className="mt-1.5 font-medium">C.P. {emitter.postalCode}</dd></div>
              <div className="sm:col-span-2 xl:col-span-3"><dt className="text-[var(--color-muted)]">Régimen fiscal</dt><dd className="mt-1.5 font-medium">{emitter.taxRegime}</dd></div>
            </dl>
          </section>
        )}

        {activeSection === "certificate" && (isLoadingCertificates ? <CertificatePanelSkeleton /> :
        <section className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white">
          <div className="flex flex-col gap-4 border-b border-[var(--color-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-[var(--color-success-soft)]/55 text-[var(--color-brand)]"><FileKey2 size={17} strokeWidth={1.6} /></span><div><h3 className="font-display text-sm font-medium">Certificados de sello digital</h3><p className="mt-0.5 text-[.64rem] text-[var(--color-muted)]">Administra los certificados utilizados para firmar tus CFDI.</p></div></div>
            {certificates.length > 0 && <button type="button" onClick={() => setShowCertificateForm((current) => !current)} className={`inline-flex h-9 items-center justify-center gap-2 rounded-xl px-3 text-[.68rem] font-medium transition ${showCertificateForm ? "border border-[var(--color-border)] text-[var(--color-muted)] hover:bg-[#f7f9f8]" : "bg-[var(--color-accent)] text-[var(--color-brand-deep)] shadow-[0_4px_12px_rgba(247,183,51,.16)] hover:bg-[var(--color-accent-hover)]"}`}>{showCertificateForm ? <X size={14} /> : <Plus size={14} />}{showCertificateForm ? "Cerrar captura" : "Cargar nuevo certificado"}</button>}
          </div>

          {(certificates.length === 0 || showCertificateForm) && <div className={`p-5 ${certificates.length === 0 ? "mx-auto max-w-2xl py-8" : "border-b border-[var(--color-border)]"}`}>
            {certificates.length === 0 && <div className="mb-5 text-center"><span className="mx-auto grid size-12 place-items-center rounded-2xl bg-[var(--color-success-soft)] text-[var(--color-brand)]"><ShieldCheck size={21} strokeWidth={1.5} /></span><h4 className="mt-4 font-display text-base font-medium">Protege y habilita la emisión de CFDI</h4><p className="mx-auto mt-2 max-w-lg text-[.68rem] leading-5 text-[var(--color-muted)]">Realiza la primera carga del certificado público, su llave privada y contraseña. Carti validará que correspondan y estén dentro de su periodo de vigencia.</p></div>}
            {certificateInfo && <p className="mb-4 rounded-xl border border-[var(--color-success)]/20 bg-[var(--color-success-soft)]/35 p-3 text-[.64rem] text-[var(--color-success)]">Serie {certificateInfo.numeroSerie} validada correctamente.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-dashed px-3 py-3 text-[.68rem] transition hover:bg-[#fafcfb] ${cerFile ? "border-[var(--color-success)]/35 bg-[var(--color-success-soft)]/25 text-[var(--color-success)]" : "border-[#cfd9d5] text-[var(--color-brand)]"}`}>{cerFile ? <FileCheck2 size={14} /> : <Upload size={14} />}<span className="min-w-0"><strong className="block truncate font-medium">{cerFile?.name ?? "Seleccionar .cer"}</strong><small className="mt-0.5 block text-[.58rem] text-[var(--color-muted)]">Certificado público</small></span><input type="file" accept=".cer,application/pkix-cert" className="hidden" onChange={(event) => setCerFile(event.target.files?.[0])} /></label>
              <label className={`flex min-w-0 cursor-pointer items-center gap-2 rounded-xl border border-dashed px-3 py-3 text-[.68rem] transition hover:bg-[#fafcfb] ${keyFile ? "border-[var(--color-success)]/35 bg-[var(--color-success-soft)]/25 text-[var(--color-success)]" : "border-[#cfd9d5] text-[var(--color-brand)]"}`}>{keyFile ? <FileCheck2 size={14} /> : <Upload size={14} />}<span className="min-w-0"><strong className="block truncate font-medium">{keyFile?.name ?? "Seleccionar .key"}</strong><small className="mt-0.5 block text-[.58rem] text-[var(--color-muted)]">Llave privada</small></span><input type="file" accept=".key,application/octet-stream" className="hidden" onChange={(event) => setKeyFile(event.target.files?.[0])} /></label>
            </div>
            <label className="field-label mt-4 block">Contraseña de la llave privada<div className="field mt-1.5"><KeyRound size={14} strokeWidth={1.6} /><input type={showPassword ? "text" : "password"} value={certificatePassword} onChange={(event) => setCertificatePassword(event.target.value)} placeholder="Contraseña del archivo .key" autoComplete="new-password" required /><button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}>{showPassword ? <EyeOff size={14} /> : <Eye size={14} />}</button></div></label>
            <button type="button" onClick={saveCertificate} disabled={!cerFile || !keyFile || !certificatePassword || isUploadingCertificate} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-brand)] px-4 py-3 text-[.68rem] font-medium text-white transition hover:bg-[var(--color-brand-deep)] disabled:cursor-not-allowed disabled:opacity-40"><ShieldCheck size={14} /> {isUploadingCertificate ? "Validando certificado…" : certificates.length === 0 ? "Validar y guardar primer certificado" : "Validar y guardar certificado"}</button>
          </div>}

          {certificates.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[50rem] text-left text-[.64rem]">
                <thead className="border-b border-[var(--color-border)] bg-[#fafbf9] text-[.57rem] uppercase tracking-[.07em] text-[var(--color-muted)]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Número de serie</th>
                    <th className="px-3 py-3 font-medium">Válido desde</th>
                    <th className="px-3 py-3 font-medium">Válido hasta</th>
                    <th className="px-3 py-3 font-medium">Protección</th>
                    <th className="px-3 py-3 text-right font-medium">Estado</th>
                    <th className="px-5 py-3 text-right font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)]">
                  {certificates.map((certificate) => (
                    <tr key={certificate.id} className="transition hover:bg-[#fafcfb]">
                      <td className="px-5 py-4">
                        <strong className="block max-w-48 truncate font-medium text-[var(--color-ink)]" title={certificate.numeroSerie}>{certificate.numeroSerie}</strong>
                        <span className="mt-1 block text-[.56rem] text-[var(--color-muted)]">{certificate.archivoCer}</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-4 text-[var(--color-muted)]">{new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" }).format(new Date(certificate.validoDesde))}</td>
                      <td className="whitespace-nowrap px-3 py-4 text-[var(--color-muted)]">{new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" }).format(new Date(certificate.validoHasta))}</td>
                      <td className="px-3 py-4 text-[var(--color-muted)]">AES-256-GCM · {certificate.tamanoClave} bits</td>
                      <td className="px-3 py-4 text-right"><span className={`inline-flex rounded-full px-2.5 py-1 text-[.57rem] font-medium ${certificate.estado === "Vigente" ? "bg-[var(--color-success-soft)] text-[var(--color-success)]" : certificate.estado === "Próximo" ? "bg-[#fff5db] text-[#9a6505]" : "bg-[#fff0f0] text-[#b43b3b]"}`}>{certificate.estado}</span></td>
                      <td className="px-5 py-4 text-right">
                        <button type="button" onClick={() => deleteCertificate(certificate)} disabled={deletingCertificateId === certificate.id} className="inline-grid size-8 place-items-center rounded-lg text-[#b65349] transition hover:bg-[#fff0f0] disabled:cursor-wait disabled:opacity-40" title="Enviar certificado a la papelera" aria-label={`Eliminar certificado ${certificate.numeroSerie}`}><Trash2 size={14} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>)}

        {activeSection === "identity" && <form onSubmit={saveFolios} className="mb-4 rounded-2xl border border-[var(--color-border)] bg-white p-5">
          <h3 className="font-semibold text-[var(--color-brand)]">Folios por razón social</h3>
          <p className="mt-1 text-xs text-[var(--color-muted)]">Deja el campo vacío para conservar la secuencia actual. Si no se ha configurado, inicia en 1.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(["cfdi", "cotizacion"] as const).map(tipo => <label key={tipo} className="grid gap-1 text-xs font-semibold">
              {tipo === "cfdi" ? "Próximo folio CFDI" : "Próximo folio de cotización"}
              <input type="number" min={nextFolios?.[tipo] ?? 1} max={999999999999999} step={1} className="rounded-xl border border-[var(--color-border)] p-2"
                placeholder={String(nextFolios?.[tipo] ?? 1)} value={folioInputs[tipo]}
                onChange={event => setFolioInputs(current => ({ ...current, [tipo]: event.target.value }))} />
            </label>)}
          </div>
          <button type="submit" disabled={savingFolios || (!folioInputs.cfdi && !folioInputs.cotizacion)} className="mt-4 rounded-xl bg-[var(--color-brand)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Guardar folios</button>
        </form>}

        {activeSection === "identity" && (
        <section className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white">
          <header className="flex items-center gap-3 border-b border-[var(--color-border)] px-5 py-4"><span className="grid size-10 place-items-center rounded-xl bg-[var(--color-success-soft)]/55 text-[var(--color-brand)]"><LayoutTemplate size={18} strokeWidth={1.6} /></span><div><h3 className="font-display text-base font-medium">Representación impresa</h3><p className="mt-1 text-[.65rem] text-[var(--color-muted)]">Elige el formato PDF y el logotipo que utilizará este emisor.</p></div></header>
          <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_18rem] sm:p-6">
            <div>
              <p className="field-label">Plantilla del CFDI</p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {([{ id: "carti-verde", name: "Carti Verde", description: "Diseño moderno, jerarquía clara y paleta institucional.", accent: "bg-[var(--color-brand)]" }, { id: "softi", name: "Softi", description: "Composición ejecutiva con acentos naranja y tarjetas redondeadas.", accent: "bg-[#ff7a19]" }, { id: "clasica", name: "Clásica", description: "Formato compacto y operativo con alta densidad de información.", accent: "bg-[#34343e]" }] as const).map((template) => <button key={template.id} type="button" onClick={() => setPdfTemplate(template.id)} className={`relative overflow-hidden rounded-2xl border p-3 text-left transition ${pdfTemplate === template.id ? "border-[var(--color-brand)] ring-2 ring-[var(--color-brand)]/10" : "border-[var(--color-border)] hover:border-[var(--color-brand)]/30"}`}>
                  <div className="aspect-[.76] rounded-xl border border-[var(--color-border)] bg-white p-3 shadow-sm"><div className={`h-5 rounded-t-md ${template.accent}`} /><div className="mt-2 grid grid-cols-[1fr_.65fr] gap-2"><div className="space-y-1"><i className="block h-2 rounded bg-[#dfe5e2]" /><i className="block h-2 w-3/4 rounded bg-[#edf0ef]" /></div><div className="h-9 rounded bg-[#f0f2f1]" /></div><div className="mt-3 h-3 rounded bg-[#e6eae8]" /><div className="mt-1 grid grid-cols-4 gap-1">{[1,2,3,4].map((item) => <i key={item} className="block h-16 rounded bg-[#f5f7f6]" />)}</div><div className="mt-3 ml-auto h-14 w-2/5 rounded bg-[#edf1ef]" /></div>
                  <div className="mt-3 flex items-start justify-between gap-3"><span><strong className="block text-[.72rem] text-[var(--color-ink)]">{template.name}</strong><small className="mt-1 block text-[.59rem] leading-4 text-[var(--color-muted)]">{template.description}</small></span>{pdfTemplate === template.id && <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--color-brand)] text-white"><Check size={13} /></span>}</div>
                </button>)}
              </div>
            </div>
            <div>
              <p className="field-label">Logotipo del emisor</p>
              <label className="mt-3 grid min-h-44 cursor-pointer place-items-center overflow-hidden rounded-2xl border border-dashed border-[#cfd9d5] bg-[#fafbfb] p-4 text-center hover:bg-white">
                {logoBase64 ? <span className="w-full"><img src={logoBase64} alt={`Logotipo de ${emitter.commercialName}`} className="mx-auto max-h-24 max-w-full object-contain" /><strong className="mt-4 block text-[.68rem] font-medium text-[var(--color-brand)]">Cambiar logotipo</strong></span> : <span><ImagePlus className="mx-auto text-[var(--color-muted)]" size={22} strokeWidth={1.5} /><strong className="mt-3 block text-[.7rem] font-medium text-[var(--color-brand)]">Subir logotipo</strong><small className="mt-1 block text-[.62rem] text-[var(--color-muted)]">PNG o JPG · Máx. 2 MB</small></span>}
                <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(event) => selectLogo(event.target.files?.[0])} />
              </label>
              {logoBase64 && <button type="button" onClick={() => setLogoBase64("")} className="mt-2 text-[.61rem] font-medium text-[#b65349]">Eliminar logotipo</button>}
            </div>
          </div>
          <footer className="flex justify-end border-t border-[var(--color-border)] bg-[var(--color-paper)]/35 px-5 py-4"><button type="button" onClick={saveIdentity} disabled={savingIdentity} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--color-accent)] px-5 text-[.68rem] font-semibold text-[var(--color-brand-deep)] disabled:opacity-60"><Save size={15} /> {savingIdentity ? "Guardando…" : "Guardar identidad visual"}</button></footer>
        </section>)}
      </div>
    </div>
  );
}
