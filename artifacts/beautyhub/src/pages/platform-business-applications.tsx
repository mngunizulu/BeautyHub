import { CompanyTrialEvidence } from '@/components/company-trial-evidence';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { useGetMyProfile, getGetMyProfileQueryKey } from '@workspace/api-client-react';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { basePath } from '@/lib/auth';
import { errorText } from '@/lib/api';

const path = '/api/admin/business-applications';
const statuses: Record<string, string> = { received: 'Eingegangen', initial_review: 'In Erstprüfung', invited: 'Vollantrag eingeladen', submitted: 'Vollantrag eingereicht', awaiting_final: 'Endprüfung ausstehend',
  changes_requested: 'Rückfrage', rejected: 'Abgelehnt', approved: 'Freigegeben', withdrawn: 'Zurückgezogen' };
const actions: Record<string, string> = { invite: 'Einladung erstellen', revoke: 'Einladung widerrufen',
  request_changes: 'Rückfrage erfassen', reject: 'Antrag ablehnen', approve: 'Betrieb freigeben', claim: 'Bearbeitung übernehmen', enterprise_offer: 'Enterprise-Angebot erfassen' };
const allowed: Record<string, string[]> = { received: ['invite', 'request_changes', 'reject'], initial_review: ['invite', 'request_changes', 'enterprise_offer', 'reject'], invited: ['invite', 'revoke', 'enterprise_offer', 'reject'],
  submitted: ['request_changes', 'enterprise_offer', 'reject', 'approve'], awaiting_final: ['request_changes', 'reject', 'approve'], changes_requested: ['invite', 'enterprise_offer', 'reject'] };
type Row = { id: string; businessName: string; ownerName: string; city: string; teamSize: string; status: string };
type Detail = { billingTestEnabled: boolean; scheduledBilling?: boolean; payment?: { id: string; planCode: string; amountCents: number; method: string; status: string; providerIntentId?: string }; reviewer: string | null; application: Row & { contactEmail: string; agreementVersion?: string; agreementAcceptedAt?: string; enterpriseOffer?: { amountCents: number; locationLimit: number }; initial: Record<string, string | string[] | number>; details: Record<string, string> | null; organizationId: string | null };
  timeline: { mailTemplate?: string; mailDelivery?: string; platformStaffId?: string; id: string; actorId: string | null; action: string; fromStatus: string | null; toStatus: string; note: string | null; createdAt: string }[] };
const labels: Record<string, string> = {
  legalName: 'Rechtlicher Name', legalForm: 'Rechtsform', representative: 'Vertretungsberechtigte Person', street: 'Straße',
  houseNumber: 'Hausnummer', postalCode: 'PLZ', city: 'Ort', billingAddress: 'Rechnungsanschrift', register: 'Register', civilNames: 'Vollständige bürgerliche Namen',
  vatId: 'USt-IdNr.', businessTaxId: 'Wirtschafts-Identifikationsnummer',
};

export default function PlatformBusinessApplications() {
  const profile = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey() } });
  if (profile.isPending) return <p role="status" className="p-8">Wird geladen …</p>;
  if (!profile.data?.isPlatformAdmin) return <p role="alert" className="p-8">Administratorzugriff erforderlich.</p>;
  return <ApplicationQueue />;
}

export function ApplicationQueue({ internal = false }: { internal?: boolean }) {
  const endpoint = internal ? "/api/ops/business-applications" : path;
  const [picked, setPicked] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState({ status: '', search: '', offset: 0 });
  const result = useQuery({ queryKey: [endpoint, filter], queryFn: ({ signal }) => {
    const params = new URLSearchParams({ offset: String(filter.offset) });
    if (filter.search) params.set('search', filter.search);
    if (filter.status) params.set('status', filter.status);
    return getBookingData<{ rows: Row[]; hasMore: boolean }>(endpoint + '?' + params, signal);
  } });
  return <section className={internal ? "space-y-4" : "mx-auto max-w-6xl space-y-4 px-5 py-10"}>
    {!internal && <Link href="/admin/betriebe" className="underline">Betriebe verwalten</Link>}
    <h1 className="font-display text-4xl">Betriebsanträge</h1>
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); setFilter({ ...filter, search: search.trim(), offset: 0 });
    }}>
      <Field id="intake-search" label="Betrieb, Ort oder Vorgangsnummer"><input id="intake-search" className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} maxLength={120} /></Field>
      <Field id="intake-status" label="Status"><select id="intake-status" className={inputCls} value={filter.status}
        onChange={(e) => setFilter({ ...filter, status: e.target.value, offset: 0 })}><option value="">Alle</option>
        {Object.entries(statuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
      <PrimaryButton testId="search-business-applications">Suchen</PrimaryButton>
    </form>
    <FormStatus error={result.error ? errorText(result.error) : undefined} />
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <section className="space-y-2" aria-label="Antragsliste">
        {result.isPending && <p role="status">Anträge werden geladen …</p>}
        {result.data?.rows.length === 0 && <p>Keine passenden Anträge.</p>}
        {result.data?.rows.map((row) => <button key={row.id} type="button" aria-pressed={picked === row.id}
          className="block w-full rounded-xl border border-border p-3 text-left aria-pressed:border-primary" onClick={() => setPicked(row.id)}>
          <strong>{row.businessName}</strong> · {statuses[row.status]}
          <span className="block text-sm">{row.city} · {row.ownerName} · Teamgröße {row.teamSize}</span>
          <span className="block break-all text-xs text-muted-foreground">{row.id}</span>
        </button>)}
        <div className="flex gap-4 text-sm">
          {filter.offset > 0 && <button className="underline" onClick={() => setFilter({ ...filter, offset: filter.offset - 25 })}>Zurück</button>}
          {result.data?.hasMore && <button className="underline" onClick={() => setFilter({ ...filter, offset: filter.offset + 25 })}>Weiter</button>}
        </div>
      </section>
      {picked && <ApplicationReview key={picked} id={picked} endpoint={endpoint} internal={internal} />}
    </div>
  </section>;
}

function ApplicationReview({ id, endpoint, internal }: { id: string; endpoint: string; internal: boolean }) {
  const qc = useQueryClient();
  const [action, setAction] = useState('');
  const [demoPlanCode, setDemoPlanCode] = useState('');
  const [note, setNote] = useState('');
  const [selectedLanguage, setLanguage] = useState<string>();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const preview = useMutation({
    mutationFn: () => sendBookingData<{ to: string; version: string; subject: string; text: string }>(
      endpoint + '/' + id + '/mail-preview', { action, language, note: note.trim() || undefined },
    ),
  });
  const [offer, setOffer] = useState({ amount: "", locations: "" });
  const detail = useQuery({ queryKey: [endpoint, id], queryFn: ({ signal }) => getBookingData<Detail>(endpoint + '/' + id, signal) });
  const language = selectedLanguage ?? (detail.data?.application.initial.language === 'en' ? 'en' : 'de');
  const change = useMutation({ mutationFn: () => sendBookingData<{ invitationPath?: string; delivery?: string }>(
    endpoint + '/' + id + '/actions', { action, ...(internal ? { language, requestId } : {}), demoPlanCode: action === 'approve' && demoPlanCode ? demoPlanCode : undefined, note: note.trim() || undefined, offer: action === "enterprise_offer" ? {
      amountCents: Math.round(Number(offer.amount.replace(",", ".")) * 100), locationLimit: Number(offer.locations),
    } : undefined }),
    onSuccess: async () => { setAction(''); setNote(''); preview.reset(); setRequestId(crypto.randomUUID()); await qc.invalidateQueries({ queryKey: [endpoint] }); },
  });
  const invitation = change.data?.invitationPath ? window.location.origin + basePath + change.data.invitationPath : undefined;
  if (!detail.data) return detail.isPending ? <p role="status">Antrag wird geladen …</p> : <FormStatus error={errorText(detail.error)} />;
  const { application: row, timeline, payment, billingTestEnabled, scheduledBilling } = detail.data;
  const options = internal
    ? (allowed[row.status] ?? []).filter((item) => ['invite', 'request_changes', 'reject', 'approve'].includes(item))
    : [...(allowed[row.status] ?? []), 'claim'];
  return <Panel title={row.businessName}>
    <p>{statuses[row.status]} · Teamgröße {row.teamSize}</p>
    <p className="text-sm">Zuständig {detail.data.reviewer ?? "Noch nicht zugewiesen"}</p>
    <p className="break-all text-xs text-muted-foreground">{id}</p>
    <dl className="my-4 space-y-1 text-sm">
      <div><dt className="inline font-medium">Kontakt </dt><dd className="inline">{row.ownerName} · {row.contactEmail}</dd></div>
      <div><dt className="inline font-medium">Geschäftliche Einladung </dt><dd className="inline">{row.initial.businessEmail || row.contactEmail}</dd></div>
      <div><dt className="inline font-medium">Ort </dt><dd className="inline">{row.initial.postalCode} {row.city}</dd></div>
      {!!row.initial.street && <div><dt className="inline font-medium">Anschrift </dt><dd className="inline">{row.initial.street} {row.initial.houseNumber}</dd></div>}
      {!!row.initial.locationCount && <div><dt className="inline font-medium">Standorte </dt><dd className="inline">{row.initial.locationCount}</dd></div>}
      {!!row.initial.message && <div><dt className="inline font-medium">Nachricht </dt><dd className="inline whitespace-pre-wrap">{row.initial.message}</dd></div>}
      {!!row.initial.phone && <div><dt className="inline font-medium">Telefon </dt><dd className="inline">{row.initial.phone}</dd></div>}
      {!!row.initial.plan && <div><dt className="inline font-medium">Tarifwunsch </dt><dd className="inline">{row.initial.plan}</dd></div>}
      {!!row.initial.source && <div><dt className="inline font-medium">Erfahren über </dt><dd className="inline">{row.initial.source}</dd></div>}
    </dl>
    {row.details && <section className="mb-4 border-t border-border pt-3">
      <h3 className="font-semibold">Vollantrag</h3>
      {row.agreementVersion && row.agreementAcceptedAt && <p className="text-sm">Vorschauvereinbarung {row.agreementVersion} angenommen am {new Date(row.agreementAcceptedAt).toLocaleString('de-DE')}.</p>}
      <dl className="grid gap-2 text-sm sm:grid-cols-2">{Object.entries(row.details).filter(([, value]) => value).map(([name, value]) =>
        <div key={name}><dt className="font-medium">{labels[name] ?? name}</dt><dd className="break-words">{value}</dd></div>)}</dl>
    </section>}
    {(!internal || row.initial.plan === "demo") && row.details && ["submitted", "awaiting_final", "approved"].includes(row.status) && <CompanyTrialEvidence key={id} applicationId={id} internal={internal} details={row.details} />}
    {row.enterpriseOffer && <p>Enterprise-Angebot · {(row.enterpriseOffer.amountCents / 100).toLocaleString("de-DE")} € · {row.enterpriseOffer.locationLimit} Standorte</p>}
    {payment && <p className="mb-3 break-words text-sm">Stripe-Testzahlung · {payment.planCode} · {new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(payment.amountCents / 100)} · {payment.method === 'card' ? 'Karte' : 'SEPA'} · {payment.status}<br />{payment.providerIntentId ?? payment.id}</p>}
    {!!options.length && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (!internal || preview.data) change.mutate(); }}>
      <Field id="intake-action" label="Nächster Schritt"><select id="intake-action" className={inputCls} value={action} onChange={(e) => { change.reset(); preview.reset(); setAction(e.target.value); }} required>
        <option value="">Bitte wählen</option>{options.map((key) => <option key={key} value={key}>{internal && key === "invite" && row.status === "invited" ? "Neuen Einladungslink erstellen" : actions[key]}</option>)}
      </select></Field>
      <Field id="intake-note" label={action === 'reject' || action === 'request_changes' ? 'Begründung (erforderlich)' : 'Vermerk (optional)'}>
        <textarea id="intake-note" className={inputCls} value={note} onChange={(e) => { setNote(e.target.value); preview.reset(); }} maxLength={1000}
          required={action === 'reject' || action === 'request_changes'} /></Field>
      {action === 'enterprise_offer' && <div className="grid gap-3 sm:grid-cols-2">
        <Field id="enterprise-monthly" label="Monatspreis in EUR"><input id="enterprise-monthly" className={inputCls} required
          pattern="[0-9]+([,.][0-9]{1,2})?" value={offer.amount} onChange={(e) => setOffer({ ...offer, amount: e.target.value })} /></Field>
        <Field id="enterprise-locations" label="Standorte"><input id="enterprise-locations" className={inputCls} type="number" min={1} max={1000} required
          value={offer.locations} onChange={(e) => setOffer({ ...offer, locations: e.target.value })} /></Field>
      </div>}
      {row.initial.plan === 'demo' && <p>Beantragt: Demo · 0 €</p>}
      {action === 'approve' && row.initial.plan === 'demo' && internal && <Field id="application-demo-plan" label="Demo-Paket">
        <select id="application-demo-plan" required className={inputCls} value={demoPlanCode} onChange={(event) => setDemoPlanCode(event.target.value)}>
          <option value="">Paket auswählen</option><option value="starter">Starter</option><option value="professional">Business</option>
          <option value="business_pro">Business Pro</option><option value="enterprise">Enterprise</option>
        </select>
      </Field>}
      {action === 'approve' && row.initial.plan !== 'demo' && <p>{scheduledBilling ? "Mit der Freigabe beginnen sieben kostenlos kündbare Tage. Die Erstzahlung wird für danach eingeplant." : billingTestEnabled || payment ? 'Die Freigabe löst die vereinbarte Stripe-Testzahlung aus. Das Dashboard ist sofort zugänglich. Veröffentlichung und kostenpflichtige Funktionen warten auf die Zahlungsbestätigung.' : 'Die Freigabe erteilt dem verifizierten Geschäftskonto Zugriff auf einen unveröffentlichten Betrieb.'}</p>}
      {internal && <>
        <label className="grid gap-1 text-sm">Sprache der E-Mail
          <select className={inputCls} value={language} onChange={(event) => { setLanguage(event.target.value); preview.reset(); }}>
            <option value="de">Deutsch</option><option value="en">English</option>
          </select>
        </label>
        <PrimaryButton type="button" testId="application-mail-preview" disabled={!action || preview.isPending} onClick={() => preview.mutate()}>E-Mail-Vorschau</PrimaryButton>
        <FormStatus error={preview.error ? errorText(preview.error) : null} />
        {preview.data && <div className="rounded-xl border p-3 text-sm" aria-label="E-Mail-Vorschau">
          <p>Empfänger {preview.data.to}</p>
          <p>Vorlage v{preview.data.version}</p>
          <p className="font-semibold">{preview.data.subject}</p>
          <p className="whitespace-pre-wrap">{preview.data.text}</p>
        </div>}
      </>}
      <PrimaryButton pending={change.isPending} disabled={!action || internal && !preview.data} testId="apply-business-application-action">{action === 'invite' ? internal ? 'Einladung per E-Mail senden' : 'Einladungslink erstellen' : 'Aktion bestätigen'}</PrimaryButton>
    </form>}
    <FormStatus error={change.error ? errorText(change.error) : undefined} />
    {internal && change.data?.delivery === 'sent' && !invitation && <p role="status">E-Mail an den Versanddienst übergeben.</p>}
    {internal && change.data?.delivery === 'manual' && !invitation && <p role="status">Aktion gespeichert. Es wurde keine E-Mail versendet.</p>}
    {invitation && <div className="mt-3 space-y-2" role="status">
      <p>{change.data?.delivery === 'sent' ? 'Einladung per E-Mail versendet.' : change.data?.delivery === 'failed' ? 'E-Mail konnte nicht verarbeitet werden. Link manuell weitergeben.' : 'Link kopieren und nur an die eingeladene Adresse weitergeben.'}</p>
      <Field id="intake-link" label="Einmallink (72 Stunden gültig)"><input id="intake-link" className={inputCls} readOnly value={invitation}
        onFocus={(event) => event.currentTarget.select()} /></Field>
    </div>}
    {row.organizationId && <p className="mt-3 break-all text-sm">Freigegebener Betrieb {row.organizationId}</p>}
    <h3 className="mt-4 font-semibold">Vorgangsverlauf</h3>
    <ol className="space-y-2 text-sm">{timeline.map((event) => <li key={event.id} className="border-b border-border py-2">
      <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('de-DE')}</time> · {actions[event.action] ?? statuses[event.action] ?? event.action}
      <p>{event.fromStatus && statuses[event.fromStatus] + ' → '}{statuses[event.toStatus]}</p>
      {event.mailTemplate && <p>Vorlage {event.mailTemplate} · {event.mailDelivery ?? "offen"}</p>}{event.note && <p className="whitespace-pre-wrap">{event.note}</p>}
      <p className="break-all text-xs text-muted-foreground">{event.id}{(event.platformStaffId || event.actorId) && ' · ' + (event.platformStaffId || event.actorId)}</p>
    </li>)}</ol>
  </Panel>;
}
