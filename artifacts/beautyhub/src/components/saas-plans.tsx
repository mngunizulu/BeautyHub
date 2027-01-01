import { customFetch } from '@workspace/api-client-react';
import { Link, useLocation, useSearch } from 'wouter';
import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { formatCents } from '@/lib/format';

type Plan = { code: 'starter' | 'professional' | 'business_pro' | 'enterprise'; name: string; monthlyCents: number; locationLimit: number; trialDays: number; emailLimit?: number | null; profileLimit?: number | null };
type State = 'trial' | 'active' | 'expired' | 'cancelled';
type Change = { action: 'activate'; planCode: Plan['code']; expectedCents: number; excludedLocationIds?: string[] } | { action: 'cancel'; feedback?: string };
type View = {
  plans: Plan[]; current: { state: State; cancelAtPeriodEnd?: boolean; pendingPlanCode?: Plan['code'] | null; planCode: Plan['code']; periodEndsAt: string } | null; locationCount: number;
  activeLocations: { id: string; name: string; city: string; newBookingsBlockedAt: string | null }[];
  renewalRecoveryEnabled?: boolean;
  renewal?: { id: string; status: 'queued' | 'processing' | 'paid' | 'failed' | 'review'; amountCents: number; dueAt: string };
  locationLimit: number | null; canAddLocation: boolean; firstPaymentPending?: boolean; demoAccessEndsAt?: string | null; demoOnly?: boolean; demoPlanCode?: Plan['code']; demoRequestedPlanCode?: Plan['code'];
  entitlements?: { marketingCampaigns: FeatureAccess; loyaltyProgram: FeatureAccess; staffAnalytics?: FeatureAccess;
    advancedExports?: FeatureAccess; multiLocationAnalytics?: FeatureAccess;
    advancedCrmFilters?: FeatureAccess; staffCrmDelegation?: FeatureAccess };
  history: { requestId: string; planCode: Plan['code']; action: Change['action'] | 'trial'; amountCents: number; createdAt: string; effectiveAt?: string | null }[];
};
type FeatureAccess = 'included' | 'legacy' | 'upgrade';
const featureAccessLabels: Record<FeatureAccess, string> = {
  included: 'Im Tarif enthalten', legacy: 'Für deinen Betrieb weiterhin verfügbar', upgrade: 'Tarifupgrade erforderlich',
};
const planRank: Plan['code'][] = ['starter', 'professional', 'business_pro', 'enterprise'];
const states = { trial: 'Testphase', active: 'Aktiv', expired: 'Abgelaufen', cancelled: 'Gekündigt' };
const labels = { trial: 'Testphase gestartet', activate: 'Tarif aktiviert', cancel: 'Tarif gekündigt' };
const date = (value: string) => new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' }).format(new Date(value));

export function BusinessSubscriptionInvoices({ organizationId }: { organizationId: string }) {
  const path = '/api/organizations/' + organizationId + '/saas/invoices';
  const [offset, setOffset] = useState(0);
  type Invoice = { id: string; number: string; amountCents: number | null; issuedAt: string; periodStartsAt: string | null; periodEndsAt: string | null; format: "test-pdf" | "zugferd-test" | "external-pdf"; canDownload: boolean; dueOn: string | null; paidAt: string | null };
  const query = useQuery({ queryKey: [path, offset],
    queryFn: ({ signal }) => getBookingData<{ invoices: Invoice[]; hasMore: boolean }>(path + '?offset=' + offset, signal) });
  const download = useMutation({
    mutationFn: (invoice: Invoice) => customFetch<Blob>(
      (invoice.format === 'external-pdf' ? path.replace(/\/invoices$/, '/external-invoices') : path) + '/' + invoice.id,
      { responseType: 'blob' },
    ),
    onSuccess: (pdf, invoice) => {
      const url = URL.createObjectURL(pdf);
      const link = document.createElement('a');
      link.href = url;
      link.download = invoice.format === 'external-pdf' ? 'Bookity-Rechnung-' + invoice.id + '.pdf' : 'Bookity-' + invoice.number + '.pdf';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  return <Panel title="Abo-Rechnungen">
    {query.isPending && <p role="status">Rechnungen werden geladen …</p>}
    <FormStatus error={query.error || download.error ? errorText(query.error ?? download.error) : undefined} />
    {query.data?.invoices.length === 0 && <p>Es liegen keine Abo-Rechnungen vor.</p>}
    <ul className="space-y-2">
      {query.data?.invoices.map((invoice) => <li key={invoice.format + invoice.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
        <span className="min-w-0 break-words"><strong>{invoice.number}</strong> · {invoice.format === 'external-pdf' ? 'Erfasst am ' : ''}{date(invoice.issuedAt)}
          {invoice.amountCents !== null && ' · ' + formatCents(invoice.amountCents)}<br />
          {invoice.format === 'external-pdf' ? <span className="text-sm">Externe Rechnung · {invoice.paidAt
            ? 'Bezahlt am ' + date(invoice.paidAt) : invoice.dueOn ? 'Fällig am ' + date(invoice.dueOn) : 'Offen'}</span>
            : <span className="text-sm">Testzahlung bestätigt</span>}
          {invoice.periodStartsAt && invoice.periodEndsAt && <span className="block text-sm">
            Leistungszeitraum {date(invoice.periodStartsAt)} bis {date(invoice.periodEndsAt)} (exklusive)
          </span>}</span>
        {invoice.canDownload ? <button type="button" className="min-h-11 underline" onClick={() => download.mutate(invoice)}
          disabled={download.isPending}>{invoice.format === 'external-pdf' ? 'Rechnung herunterladen' : invoice.format === 'zugferd-test' ? 'ZUGFeRD-Testrechnung herunterladen' : 'Testrechnung herunterladen'}
          <span className="sr-only"> {invoice.number}</span></button> : <span className="text-sm">Rechnung wird geprüft</span>}
      </li>)}
    </ul>
    <div className="flex gap-4">
      {offset > 0 && <button type="button" className="underline" onClick={() => setOffset(offset - 20)}>Zurück</button>}
      {query.data?.hasMore && <button type="button" className="underline" onClick={() => setOffset(offset + 20)}>Weitere Rechnungen</button>}
    </div>
  </Panel>;
}

export function BusinessSaasPlan({ organizationId }: { organizationId: string }) {
  const path = '/api/organizations/' + organizationId + '/saas';
  const query = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<View>(path, signal),
    refetchInterval: (entry) => ['queued', 'processing'].includes(entry.state.data?.renewal?.status ?? '') ? 3000 : false });
  const [selection, setSelection] = useState<{ change: Change; requestId: string }>();
  const save = useMutation({
    mutationFn: (request: NonNullable<typeof selection>) =>
      sendBookingData(path + '/changes', { ...request.change, requestId: request.requestId }),
    onSuccess: async () => { await query.refetch(); setSelection(undefined); },
  });
  const demoRequest = useMutation({
    mutationFn: (planCode: Plan['code']) => sendBookingData(path + '/demo-plan', { planCode }, 'PUT'),
    onSuccess: () => query.refetch(),
  });
  const view = query.data;
  const demoDays = view?.demoAccessEndsAt ? Math.max(0, Math.ceil((+new Date(view.demoAccessEndsAt) - Date.now()) / 86400000)) : 0;
  const current = view?.current;
  const plan = view?.plans.find(({ code }) => code === current?.planCode);
  const isDowngrade = (offer: Plan) => !!current && ['active', 'trial'].includes(current.state)
    && planRank.indexOf(offer.code) < planRank.indexOf(current.planCode);
  const selectedPlanCode = selection?.change.action === 'activate' ? selection.change.planCode : undefined;
  const target = view?.plans.find(({ code }) => code === selectedPlanCode);
  const scheduled = !!target && isDowngrade(target);
  const exclusionsNeeded = scheduled ? Math.max(0, (view?.locationCount ?? 0) - target.locationLimit) : 0;
  const excludedIds = selection?.change.action === 'activate' ? selection.change.excludedLocationIds ?? [] : [];
  const choose = (change: Change) => { save.reset(); setSelection({ change, requestId: crypto.randomUUID() }); };
  return <Panel title="Bookity-Geschäftstarif">
    {query.isPending && <p role="status">Tarife werden geladen …</p>}
    {query.isError && <button type="button" className="underline" onClick={() => query.refetch()}>Tarife erneut laden</button>}
    {view && <>
      {current?.pendingPlanCode && <div role="status" className="rounded-xl border p-3">
        <p>Wechsel zu {view.plans.find(({ code }) => code === current.pendingPlanCode)?.name ?? current.pendingPlanCode} zum {date(current.periodEndsAt)} vorgemerkt.</p>
        {view.activeLocations.filter(({ newBookingsBlockedAt }) => newBookingsBlockedAt).map(({ id, name }) =>
          <p key={id} className="text-sm">{name} nimmt danach keine neuen Buchungen an.</p>)}
      </div>}
      <p>{current ? [plan?.name ?? current.planCode, states[current.state], date(current.periodEndsAt)].join(' · ')
        : view.firstPaymentPending ? 'Erstzahlung ausstehend' : 'Bestandsbetrieb ohne aktiven Tarif'}</p>
      {view.renewal && <p role="status" className="text-sm">
        Testverlängerung vom {date(view.renewal.dueAt)} · {formatCents(view.renewal.amountCents)} · {
          { queued: 'ausstehend', processing: 'in Bearbeitung', paid: 'bestätigt',
            failed: 'fehlgeschlagen. Die Laufzeit wurde nicht verlängert.', review: 'muss geprüft werden' }[view.renewal.status]
        }
      </p>}
      {view.renewalRecoveryEnabled && view.renewal &&
        <RenewalRecovery key={view.renewal.id} path={path} renewal={view.renewal} refresh={query.refetch} />}
      <p className="text-sm">{view.locationLimit == null
        ? `${view.locationCount} Standorte eingerichtet`
        : `${view.locationCount} von ${view.locationLimit} Standorten belegt`}</p>
      {view.canAddLocation === false && <p className="text-sm">
        Im aktuellen Tarif kannst du keinen weiteren Standort anlegen.
      </p>}
      {view.demoAccessEndsAt && demoDays > 0 && <p>Demo mit {view.plans.find(({ code }) => code === view.demoPlanCode)?.name ?? 'Business Pro'} · noch {demoDays} {demoDays === 1 ? 'Tag' : 'Tage'} · bis {date(view.demoAccessEndsAt)}.</p>}
      {view.demoOnly && demoDays === 0 && <div role="status" className="rounded-xl border p-3">
        <p>Deine Demo ist abgelaufen. Möchtest du Bookity-Partner werden? Wähle dein Paket und sende uns deine Anfrage.</p>
        {view.demoRequestedPlanCode && <p>Angefragt: {view.plans.find(({ code }) => code === view.demoRequestedPlanCode)?.name}</p>}
        <FormStatus error={demoRequest.error ? errorText(demoRequest.error) : null} />
      </div>}
      {view.entitlements && <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div><dt>Marketingkampagnen</dt><dd>{featureAccessLabels[view.entitlements.marketingCampaigns]}</dd></div>
        <div><dt>Treueprogramm</dt><dd>{featureAccessLabels[view.entitlements.loyaltyProgram]}</dd></div>
        {view.entitlements.staffAnalytics && <div><dt>Mitarbeitendenauswertung</dt>
          <dd>{featureAccessLabels[view.entitlements.staffAnalytics]}</dd></div>}
        {view.entitlements.advancedCrmFilters && <div><dt>CRM-Filter nach Besuchszahl</dt>
          <dd>{featureAccessLabels[view.entitlements.advancedCrmFilters]}</dd></div>}
        {view.entitlements.staffCrmDelegation && <div><dt>Individueller Filialzugriff</dt>
          <dd>{featureAccessLabels[view.entitlements.staffCrmDelegation]}</dd></div>}
        {view.entitlements.advancedExports && <div><dt>Berichts-CSV</dt>
          <dd>{featureAccessLabels[view.entitlements.advancedExports]}</dd></div>}
        {view.entitlements.multiLocationAnalytics && <div><dt>Auswertung aller Standorte</dt>
          <dd>{featureAccessLabels[view.entitlements.multiLocationAnalytics]}</dd></div>}
      </dl>}
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {view.plans.map((offer) => <div key={offer.code} className="space-y-2 rounded-xl border p-3">
          <p className="font-semibold">{offer.name}</p>
          {offer.code === 'enterprise' ? <p>Individuelles Angebot</p> : <>
            <p>{formatCents(offer.monthlyCents)} / 30 Tage</p>
            <p>Bis zu {offer.locationLimit} {offer.locationLimit === 1 ? 'Standort' : 'Standorte'}</p>
            <p>{offer.profileLimit ?? 'Unbegrenzte'} Mitarbeitendenprofile</p>
            {offer.emailLimit != null && <p>{offer.emailLimit.toLocaleString('de-DE')} E-Mails pro Abrechnungsmonat</p>}
          </>}
          {offer.code === 'enterprise' && <Link href="/konto/support" className="block text-sm underline">
            Enterprise-Konditionen anfragen
          </Link>}
          {isDowngrade(offer) && <p className="text-sm">Wechsel zum Ende der laufenden Periode.</p>}
          {view.demoOnly && demoDays === 0 && <PrimaryButton type="button" testId={'request-demo-plan-' + offer.code}
            pending={demoRequest.isPending} disabled={view.demoRequestedPlanCode === offer.code}
            onClick={() => demoRequest.mutate(offer.code)}>Tarif anfragen</PrimaryButton>}
          {!view.demoOnly && offer.code !== 'enterprise' && <PrimaryButton type="button" variant="ghost" testId={'select-saas-' + offer.code}
            disabled={view?.firstPaymentPending || save.isPending || (current?.state === 'active' && current.planCode === offer.code)}
            onClick={() => choose({ action: 'activate', planCode: offer.code, expectedCents: offer.monthlyCents,
              excludedLocationIds: current?.pendingPlanCode === offer.code
                ? view.activeLocations.filter(({ newBookingsBlockedAt }) => newBookingsBlockedAt).map(({ id }) => id) : undefined })}>
            {current?.pendingPlanCode === offer.code ? 'Auswahl bearbeiten' : 'Tarif wählen'}
          </PrimaryButton>}
        </div>)}
      </div>
      {current?.cancelAtPeriodEnd && current.state !== 'cancelled' && <p className="mt-4">Kündigung zum {date(current.periodEndsAt)} vorgemerkt.</p>}
      {current && !current.cancelAtPeriodEnd && current.state !== 'cancelled' && <button type="button" className="mt-4 underline" disabled={view?.firstPaymentPending || save.isPending}
        onClick={() => choose({ action: 'cancel' })}>Tarif kündigen</button>}
      {selection && <div className="mt-4 space-y-2 rounded-xl border p-3">
        <p>{selection.change.action === 'cancel'
          ? (current && current.state !== 'expired' ? 'Dein Tarif bleibt bis zum ' + date(current.periodEndsAt) + ' nutzbar.' : 'Der Tarif ist bereits abgelaufen.')
          : scheduled && current ? 'Der bisherige Tarif gilt bis zum ' + date(current.periodEndsAt) + '. Der neue Tarif beginnt anschließend.'
          : 'Die simulierte Abrechnung startet einen neuen Zeitraum von 30 Tagen und ersetzt den laufenden Zeitraum.'}</p>
        {scheduled && exclusionsNeeded > 0 && <fieldset className="space-y-2" disabled={save.isPending}>
          <legend className="font-medium">Standorte vom neuen Tarif ausschließen</legend>
          <p className="text-sm">Wähle {exclusionsNeeded} {exclusionsNeeded === 1 ? 'Standort' : 'Standorte'}. Bestehende Termine bleiben erhalten. Ab dem Tarifwechsel sind dort keine neuen Buchungen möglich.</p>
          {view.activeLocations.map(({ id, name, city }) => <label key={id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={excludedIds.includes(id)} onChange={(event) => {
              if (selection.change.action !== 'activate') return;
              const ids = event.target.checked ? [...excludedIds, id] : excludedIds.filter((entry) => entry !== id);
              choose({ ...selection.change, excludedLocationIds: ids });
            }} />
            {name}{city && ' · ' + city}
          </label>)}
          <p aria-live="polite" className="text-sm">{excludedIds.length} von {exclusionsNeeded} ausgewählt</p>
        </fieldset>}
        {current?.pendingPlanCode && !scheduled && <p className="text-sm">Diese Änderung ersetzt den vorgemerkten Downgrade.</p>}
        {selection.change.action === 'cancel' && <>
          <Field id="saas-cancel-feedback" label="Warum kündigst du? (optional)">
            <textarea id="saas-cancel-feedback" className={inputCls} maxLength={500} disabled={save.isPending} value={selection.change.feedback ?? ''}
              onChange={(event) => setSelection({ ...selection, change: { action: 'cancel', feedback: event.target.value }, requestId: crypto.randomUUID() })} />
          </Field>
          {plan && view.plans.some((offer) => offer.monthlyCents < plan.monthlyCents) &&
            <p className="text-sm">Du kannst oben auch einen günstigeren Tarif auswählen.</p>}
        </>}
        <div className="flex flex-wrap gap-3">
          <PrimaryButton type="button" testId="confirm-saas-change" pending={save.isPending} disabled={scheduled && excludedIds.length !== exclusionsNeeded}
            onClick={() => save.mutate(selection)}>Bestätigen</PrimaryButton>
          <button type="button" className="underline" disabled={view?.firstPaymentPending || save.isPending} onClick={() => { setSelection(undefined); save.reset(); }}>Abbrechen</button>
        </div>
      </div>}
      {!!view.history.length && <ul className="mt-4 space-y-1 text-sm">
        {view.history.map((event) => <li key={event.requestId}>
          {date(event.createdAt)} · {event.effectiveAt ? 'Downgrade vorgemerkt zum ' + date(event.effectiveAt) : labels[event.action]} · {view.plans.find((p) => p.code === event.planCode)?.name ?? event.planCode}
          {event.action === 'activate' && ' · ' + formatCents(event.amountCents) + ' simuliert'}
        </li>)}
      </ul>}
    </>}
    <FormStatus error={save.error ? errorText(save.error) : null} />
  </Panel>;
}

const adminPath = '/api/admin/saas-plans';

function RenewalRecovery({ path, renewal, refresh }: {
  path: string; renewal: NonNullable<View['renewal']>; refresh: () => void;
}) {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const sessionId = new URLSearchParams(search).get('renewal_session');
  const [accepted, setAccepted] = useState(false);
  const [method, setMethod] = useState<'card' | 'sepa_debit'>('card');
  const completion = useQuery({ queryKey: [path, 'renewal-recovery', sessionId], enabled: !!sessionId, retry: false,
    queryFn: async () => {
      await sendBookingData(path + '/renewal/complete', { sessionId });
      return true;
    },
  });
  const start = useMutation({ mutationFn: () => sendBookingData<{ url: string }>(path + '/renewal/setup', {
    renewalId: renewal.id, requestId: crypto.randomUUID(), method, expectedAmountCents: renewal.amountCents,
    authorizeRetryAndRenewals: true,
  }), onSuccess: ({ url }) => window.location.assign(url) });
  useEffect(() => {
    if (!sessionId || !completion.data) return;
    const params = new URLSearchParams(search);
    params.delete('renewal_session');
    navigate(location + (params.size ? '?' + params : ''), { replace: true });
    refresh();
  }, [sessionId, completion.data, location, navigate, search, refresh]);
  if (sessionId) return completion.isError
    ? <FormStatus error={errorText(completion.error)} />
    : <p role="status">Die neue Test-Zahlungsmethode wird geprüft …</p>;
  if (renewal.status !== 'failed') return null;
  return <form className="space-y-3 rounded-xl border p-3" onSubmit={(event) => {
    event.preventDefault();
    if (accepted && !start.isPending) start.mutate();
  }}>
    <h3 className="font-semibold">Test-Zahlungsmethode aktualisieren</h3>
    <Field id="renewal-method" label="Neue Zahlungsmethode">
      <select id="renewal-method" className={inputCls} value={method} onChange={(event) => {
        setMethod(event.target.value === 'sepa_debit' ? 'sepa_debit' : 'card'); setAccepted(false);
      }}>
        <option value="card">Karte</option><option value="sepa_debit">SEPA-Lastschrift</option>
      </select>
    </Field>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={accepted}
      onChange={(event) => setAccepted(event.target.checked)} />
      Ich autorisiere die offene Testzahlung über {formatCents(renewal.amountCents)} und weitere monatliche Testverlängerungen mit dieser Zahlungsmethode.
    </label>
    <PrimaryButton testId="reauthorize-test-renewal" disabled={!accepted} pending={start.isPending}>Bei Stripe neu autorisieren</PrimaryButton>
    <FormStatus error={start.error ? errorText(start.error) : undefined} />
  </form>;
}

export function PlatformPlanSettings() {
  const plans = useQuery({ queryKey: [adminPath], queryFn: ({ signal }) => getBookingData<Plan[]>(adminPath, signal) });
  return <div className="mx-auto max-w-3xl space-y-4 px-5 py-10">
    <h1 className="font-display text-4xl">Geschäftstarife verwalten</h1>
    {plans.isPending && <p role="status">Tarife werden geladen …</p>}
    <FormStatus error={plans.error ? errorText(plans.error) : null} />
    {plans.data?.map((plan) => <PlanEditor key={plan.code} plan={plan} refresh={() => plans.refetch()} />)}
  </div>;
}

function PlanEditor({ plan, refresh }: { plan: Plan; refresh: () => Promise<unknown> }) {
  const [draft, setDraft] = useState<Omit<Plan, 'code'>>();
  const value = draft ?? plan;
  const update = (key: 'monthlyCents' | 'locationLimit' | 'trialDays', text: string) =>
    setDraft({ ...value, [key]: Number(text) });
  const save = useMutation({
    mutationFn: () => sendBookingData(adminPath + '/' + plan.code, {
      name: value.name, monthlyCents: value.monthlyCents, locationLimit: value.locationLimit, trialDays: value.trialDays,
    }, 'PUT'),
    onSuccess: async () => { await refresh(); setDraft(undefined); },
  });
  return <Panel title={plan.name}>
    <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
      <fieldset className="space-y-3" disabled={save.isPending}>
        <Field id={plan.code + '-name'} label="Tarifname"><input id={plan.code + '-name'} className={inputCls} required maxLength={80}
          value={value.name} onChange={(event) => setDraft({ ...value, name: event.target.value })} /></Field>
        <Field id={plan.code + '-price'} label="Preis je 30 Tage in Cent"><input id={plan.code + '-price'} className={inputCls}
          type="number" min={0} max={10000000} required value={value.monthlyCents}
          onChange={(event) => update('monthlyCents', event.target.value)} /></Field>
        <Field id={plan.code + '-limit'} label="Standortlimit"><input id={plan.code + '-limit'} className={inputCls}
          type="number" min={1} max={1000} required value={value.locationLimit} onChange={(event) => update('locationLimit', event.target.value)} /></Field>
        {plan.code === 'professional' && <Field id={plan.code + '-trial'} label="Testphase in Tagen"><input id={plan.code + '-trial'}
          className={inputCls} type="number" min={0} max={90} required value={value.trialDays}
          onChange={(event) => update('trialDays', event.target.value)} /></Field>}
        <PrimaryButton testId={'save-saas-plan-' + plan.code} disabled={!draft} pending={save.isPending}>Tarif speichern</PrimaryButton>
      </fieldset>
      {save.isSuccess && <p role="status">Tarif gespeichert.</p>}
      <FormStatus error={save.error ? errorText(save.error) : null} />
    </form>
  </Panel>;
}
