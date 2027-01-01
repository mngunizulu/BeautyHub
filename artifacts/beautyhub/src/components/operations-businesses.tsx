import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';

const path = '/api/ops/businesses';
const plans: Record<string, string> = { starter: 'Starter', professional: 'Business', business_pro: 'Business Pro', enterprise: 'Enterprise', demo: 'Demo aktiv', none: 'Ohne Tarif' };
const payments: Record<string, string> = {
  setup: 'Einrichtung offen', ready: 'Zahlungsmethode hinterlegt', queued: 'Zahlung vorgemerkt', processing: 'Wird verarbeitet',
  action_required: 'Bestätigung erforderlich', failed: 'Fehlgeschlagen', paid: 'Bezahlt',
  review: 'Manuelle Prüfung', pending: 'Ausstehend', unknown: 'Kein Zahlungsnachweis',
};
const states: Record<string, string> = { active: 'Aktiv', trial: 'Testphase', expired: 'Abgelaufen', cancelled: 'Gekündigt' };
const date = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });
type Business = {
  id: string; name: string; plan: string | null; payment: string; subscriptionState: string | null; locationCount: number;
  invoiceId: string | null; dueOn: string | null; invoiceReference: string | null; daysOverdue: number | null;
  paymentSignal: keyof typeof signals;
  firstPaymentPending: boolean; demoActive: boolean; demoAccessEndsAt: string | null; demoPlanCode?: string; demoRequest?: string; demoApplicationOnly?: boolean;
};
const signals = {
  unknown: { label: "Keine offene Rechnung erfasst", color: "bg-gray-400" },
  normal: { label: "Keine Warnstufe", color: "bg-green-600" },
  orange: { label: "Überfällig", color: "bg-orange-500" },
  red: { label: "Stark überfällig", color: "bg-red-600" },
};
const dueDate = new Intl.DateTimeFormat("de-DE", { timeZone: "UTC", dateStyle: "medium" });
type Page = { rows: Business[]; hasMore: boolean; previewDays: number; canEditDemoDuration: boolean };
const options = (values: Record<string, string>, all: string) => <>
  <option value="">{all}</option>
  {Object.entries(values).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
</>;

export function OperationsBusinesses({ canGrant, canExport }: { canGrant: boolean; canExport: boolean }) {
  const [values, setValues] = useState({ search: '', plan: '', payment: '', sort: 'name' });
  const [filters, setFilters] = useState(values);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<{ id: string; requestId: string; name: string }>();
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const query = useQuery({ queryKey: [path, filters, offset], queryFn: ({ signal }) =>
    getBookingData<Page>(path + '?' + params + '&offset=' + offset, signal) });
  const [demoPackage, setDemoPackage] = useState('business_pro');
  const [days, setDays] = useState<number>();
  const duration = useMutation({
    mutationFn: (value: number) => sendBookingData(path + '/demo-settings', { days: value }, 'PUT'),
    onSuccess: async () => { setDays(undefined); await query.refetch(); },
  });
  const grant = useMutation({
    mutationFn: (row: NonNullable<typeof selected>) => sendBookingData(path + '/' + row.id + '/demo/' + row.requestId, { planCode: demoPackage }, 'PUT'),
    onSuccess: async () => { setSelected(undefined); await query.refetch(); },
  });
  const [invoiceBusiness, setInvoiceBusiness] = useState<string>();
  const invoice = useMutation({
    mutationFn: ({ id, reference, dueOn, pdf }: { id: string; reference: string; dueOn: string; pdf?: File }) => {
      const endpoint = path + "/" + id + "/invoices";
      if (!pdf) return sendBookingData(endpoint, { reference, dueOn }, "POST");
      if (pdf.size > 3 * 1024 * 1024) throw new Error("Die PDF-Datei darf höchstens 3 MiB groß sein.");
      return customFetch(endpoint, { method: "POST", body: pdf, headers: {
        "Content-Type": "application/pdf",
        "Bookity-Invoice-Metadata": encodeURIComponent(JSON.stringify({ reference, dueOn })),
      } });
    },
    onSuccess: async () => { setInvoiceBusiness(undefined); await query.refetch(); },
  });
  const settle = useMutation({
    mutationFn: ({ id, invoiceId }: { id: string; invoiceId: string }) =>
      sendBookingData(path + "/" + id + "/invoices/" + invoiceId + "/paid", {}, "PUT"),
    onSuccess: async () => { await query.refetch(); },
  });
  const download = useMutation({
    mutationFn: () => customFetch<Blob>(path + '/export?' + params, { responseType: 'blob' }),
    onSuccess: (file) => {
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bookity-betriebe.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  return <Panel title="Betriebe und Abrechnung">
    {query.data?.canEditDemoDuration && <form className="mb-5 flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); if (days !== undefined) duration.mutate(days);
    }}>
      <label className="grid gap-1 text-sm">Demo-Standarddauer (Tage)
        <input type="number" min={1} max={90} required className={inputCls}
          value={days ?? query.data.previewDays} onChange={(event) => setDays(event.target.valueAsNumber || undefined)} />
      </label>
      <PrimaryButton testId="save-demo-duration" pending={duration.isPending} disabled={days === undefined}>Standarddauer speichern</PrimaryButton>
      <FormStatus error={duration.error ? errorText(duration.error) : null} success={duration.isSuccess ? 'Standarddauer gespeichert.' : null} />
    </form>}
    <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      setFilters(values); setOffset(0); setSelected(undefined);
    }}>
      <label className="grid gap-1 text-sm">Betriebsname
        <input className={inputCls} value={values.search} maxLength={120} onChange={(e) => setValues({ ...values, search: e.target.value })} />
      </label>
      <label className="grid gap-1 text-sm">Tarif
        <select className={inputCls} value={values.plan} onChange={(e) => setValues({ ...values, plan: e.target.value })}>{options(plans, 'Alle Tarife')}</select>
      </label>
      <label className="grid gap-1 text-sm">Erstzahlung
        <select className={inputCls} value={values.payment} onChange={(e) => setValues({ ...values, payment: e.target.value })}>{options(payments, 'Alle Zahlungsstatus')}</select>
      </label>
      <label className="grid gap-1 text-sm">Sortieren nach
        <select className={inputCls} value={values.sort} onChange={(e) => setValues({ ...values, sort: e.target.value })}>
          <option value="name">Name</option><option value="plan">Tarif</option><option value="payment">Zahlungsstatus</option>
        </select>
      </label>
      <PrimaryButton testId="ops-business-filter">Filtern</PrimaryButton>
      {canExport && <PrimaryButton type="button" testId="ops-business-export" pending={download.isPending} onClick={() => download.mutate()}>CSV exportieren</PrimaryButton>}
    </form>
    <p className="mb-3 text-sm text-muted-foreground">Die Zahlungsampel zeigt die älteste erfasste offene Rechnung. Orange beginnt ab 7, Rot ab 30 Tagen Überfälligkeit.</p>
    {query.isPending && <p role="status">Betriebe werden geladen …</p>}
    <FormStatus error={query.error || grant.error || download.error || invoice.error || settle.error ? errorText(query.error ?? grant.error ?? download.error ?? invoice.error ?? settle.error) : null} />
    {query.data?.rows.length === 0 && <p>Keine passenden Betriebe gefunden.</p>}
    <ul className="space-y-3">
      {query.data?.rows.map((row) => <li key={row.id} className="space-y-2 rounded-xl border p-3 text-sm">
        <h3 className="font-semibold">{row.name}</h3>
        <p>{plans[row.plan ?? 'none']}{row.subscriptionState && ' · ' + states[row.subscriptionState]} · {row.locationCount} Standorte</p>
        <p>Erstzahlung {payments[row.payment]}</p>
        <p className="flex items-center gap-2">
          <span aria-hidden="true" className={'size-3 rounded-full ' + signals[row.paymentSignal].color} />
          {signals[row.paymentSignal].label}
          {row.dueOn && ' · Rechnung ' + row.invoiceReference + ' · Fällig am ' + dueDate.format(new Date(row.dueOn))}
          {row.daysOverdue !== null && row.daysOverdue > 0 && ' · ' + row.daysOverdue + ' Tage überfällig'}
        </p>
        {canExport && <div className="flex flex-wrap gap-3">
          <button type="button" className="underline" onClick={() => { invoice.reset(); setInvoiceBusiness(row.id); }}>Externe Forderung erfassen</button>
          {row.invoiceId && <button type="button" className="underline" disabled={settle.isPending} onClick={() => {
            if (row.invoiceId && window.confirm('Zahlung für Rechnung ' + row.invoiceReference + ' bestätigen?')) {
              settle.mutate({ id: row.id, invoiceId: row.invoiceId });
            }
          }}>Rechnung als bezahlt markieren</button>}
        </div>}
        {canExport && invoiceBusiness === row.id && <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const pdf = fields.get('pdf');
          invoice.mutate({ id: row.id, reference: String(fields.get('reference')), dueOn: String(fields.get('dueOn')),
            pdf: pdf instanceof File && pdf.size > 0 ? pdf : undefined });
        }}>
          <label className="grid gap-1">Rechnungsnummer
            <input name="reference" className={inputCls} required maxLength={100} />
          </label>
          <label className="grid gap-1">Fällig laut Rechnung
            <input name="dueOn" type="date" className={inputCls} required />
          </label>
          <Field id="external-invoice-pdf" label="Rechnung als PDF (optional, max. 3 MiB)">
            <input id="external-invoice-pdf" name="pdf" type="file" accept="application/pdf,.pdf" className={inputCls} />
          </Field>
          <p className="w-full text-sm text-muted-foreground">Mit PDF kann der Betriebsinhaber die Rechnung unter „Abo-Rechnungen“ herunterladen.</p>
          <PrimaryButton testId="ops-save-invoice" pending={invoice.isPending}>Rechnung speichern</PrimaryButton>
          <button type="button" className="underline" disabled={invoice.isPending} onClick={() => setInvoiceBusiness(undefined)}>Abbrechen</button>
        </form>}
        {row.demoActive && row.demoAccessEndsAt && <p className="font-medium">Demo {plans[row.demoPlanCode ?? 'business_pro']} aktiv bis {date.format(new Date(row.demoAccessEndsAt))}</p>}
        {row.demoRequest && <p>Nach Demo angefragt: {plans[row.demoRequest]}</p>}
        {canGrant && !row.demoApplicationOnly && !row.demoActive && !row.firstPaymentPending && selected?.id !== row.id &&
          <button type="button" className="underline" disabled={grant.isPending} onClick={() => {
            grant.reset(); setSelected({ id: row.id, name: row.name, requestId: crypto.randomUUID() });
          }}>Demo-Zugang vergeben</button>}
        {selected?.id === row.id && <div className="space-y-2">
          <p>Demo-Zugang für {selected.name} für {query.data?.previewDays} Tage freischalten?</p>
          <label className="grid gap-1 text-sm">Demo-Paket
            <select className={inputCls} value={demoPackage} disabled={grant.isPending} onChange={(event) => setDemoPackage(event.target.value)}>
              {Object.entries(plans).filter(([code]) => code !== 'demo' && code !== 'none').map(([code, name]) =>
                <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <PrimaryButton type="button" testId="ops-confirm-demo" pending={grant.isPending} onClick={() => grant.mutate(selected)}>Demo freischalten</PrimaryButton>
          <button type="button" className="ml-3 underline" disabled={grant.isPending} onClick={() => { grant.reset(); setSelected(undefined); }}>Abbrechen</button>
        </div>}
      </li>)}
    </ul>
    <div className="mt-4 flex gap-3">
      {offset > 0 && <button type="button" className="underline" onClick={() => { setSelected(undefined); setOffset(offset - 20); }}>Zurück</button>}
      {query.data?.hasMore && <button type="button" className="underline" onClick={() => { setSelected(undefined); setOffset(offset + 20); }}>Weitere Betriebe</button>}
    </div>
  </Panel>;
}


