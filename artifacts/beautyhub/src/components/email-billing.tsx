import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useSearch } from 'wouter';
import { FormStatus, Panel, PrimaryButton } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import { formatCents } from '@/lib/format';

type Purchase = { kind: 'addon'; units: number; expectedCents: number; requestId: string }
  | { kind: 'overage'; expectedCents: number; requestId: string };
type Bill = { id: string; kind: Purchase['kind']; units: number; amountCents: number;
  status: 'pending' | 'paid' | 'expired'; createdAt: string; periodEndsAt: string | null };
type Billing = { enabled: boolean; canBuyAddon: boolean; addons: { units: number; cents: number }[];
  unbilledCents: number; minimumOverageCents: number; history: Bill[] };
type Checkout = { status: Bill['status']; url?: string };
const number = new Intl.NumberFormat('de-DE');
const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'Europe/Berlin' });

export function EmailBillingPanel({ organizationId }: { organizationId: string }) {
  const path = '/api/organizations/' + organizationId + '/email-billing';
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const search = useSearch();
  const returnSession = new URLSearchParams(search).get('quota_session');
  const [request, setRequest] = useState<Purchase>();
  const billing = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Billing>(path, signal) });
  const refresh = async () => {
    await Promise.all([client.invalidateQueries({ queryKey: [path] }),
      client.invalidateQueries({ queryKey: ['/api/organizations/' + organizationId + '/email-quota'] })]);
  };
  const checkout = useMutation({
    mutationFn: (data: Purchase | string) => typeof data === 'string'
      ? sendBookingData<Checkout>(path + '/checkout/' + data)
      : sendBookingData<Checkout>(path + '/checkout', data),
    onSuccess: async (result) => {
      if (result.url) { window.location.assign(result.url); return; }
      await refresh();
    },
    onError: () => { void refresh(); },
  });
  const complete = useMutation({
    mutationFn: (sessionId: string) => sendBookingData<Checkout>(path + '/complete', { sessionId }),
    onSuccess: async (result) => {
      if (result.status !== 'pending') navigate('/unternehmen/' + organizationId + '?bereich=organisation', { replace: true });
      await refresh();
    },
  });
  const data = billing.data;
  const buy = (kind: Purchase['kind'], cents: number, units = 0) => {
    const unchanged = request?.kind === kind && request.expectedCents === cents &&
      (request.kind === 'overage' || request.units === units);
    const next = unchanged ? request : kind === 'addon'
      ? { kind, units, expectedCents: cents, requestId: crypto.randomUUID() } as const
      : { kind, expectedCents: cents, requestId: crypto.randomUUID() } as const;
    setRequest(next);
    checkout.mutate(next);
  };
  return <Panel title="E-Mail-Zusatzkontingente und Mehrverbrauch">
    {billing.isPending && <p role="status">E-Mail-Abrechnung wird geladen …</p>}
    <FormStatus error={billing.error ? errorText(billing.error) : null} />
    {data && <div className="space-y-4">
      {!data.enabled && <p className="text-sm">Zahlungen sind nur in der eingerichteten lokalen Stripe-Testumgebung verfügbar.</p>}
      <p className="text-sm">Zusatzkontingente gelten für den laufenden Abrechnungszeitraum. Überzählige Buchungs-E-Mails kosten 0,01 € pro E-Mail.</p>
      <ul className="grid gap-2 sm:grid-cols-3">
        {data.addons.map(({ units, cents }) => <li key={units} className="space-y-2 rounded-lg border p-3">
          <p><strong>{number.format(units)} E-Mails</strong> · {formatCents(cents)}</p>
          <PrimaryButton type="button" testId={'buy-email-addon-' + units} disabled={!data.enabled || !data.canBuyAddon || checkout.isPending}
            onClick={() => buy('addon', cents, units)}>Im Testmodus kaufen</PrimaryButton>
        </li>)}
      </ul>
      {data.enabled && !data.canBuyAddon && <p className="text-sm">Für den aktuellen Zeitraum ist kein Zusatzpaket verfügbar.</p>}
      <section className="space-y-2" aria-label="Offener Mehrverbrauch">
        <p>Offener Mehrverbrauch aus abgeschlossenen Abrechnungszeiträumen · <strong>{formatCents(data.unbilledCents)}</strong></p>
        {data.unbilledCents > 0 && data.unbilledCents < data.minimumOverageCents &&
          <p className="text-sm">Der Betrag wird vorgetragen. Zahlung ab {formatCents(data.minimumOverageCents)}.</p>}
        {data.unbilledCents >= data.minimumOverageCents && <PrimaryButton type="button" testId="pay-email-overage"
          disabled={!data.enabled || checkout.isPending} onClick={() => buy('overage', data.unbilledCents)}>Mehrverbrauch im Testmodus bezahlen</PrimaryButton>}
      </section>
      {data.enabled && returnSession && <div className="space-y-2">
        <p>Du bist aus Stripe zurückgekehrt. Prüfe den Zahlungsstatus, um die Zahlung zu verbuchen.</p>
        <PrimaryButton type="button" testId="confirm-email-billing" pending={complete.isPending}
          onClick={() => complete.mutate(returnSession)}>Stripe-Zahlung prüfen</PrimaryButton>
      </div>}
      <FormStatus error={checkout.error || complete.error ? errorText(checkout.error ?? complete.error) : null}
        success={complete.data?.status === 'paid' ? 'Stripe-Testzahlung verbucht.' : null} />
      {complete.data?.status === 'pending' && <p role="status">Stripe hat die Zahlung noch nicht bestätigt.</p>}
      {!!data.history.length && <section aria-label="Zahlungsverlauf"><h3 className="font-semibold">Zahlungsverlauf</h3>
        <ul className="space-y-2">{data.history.map((bill) => <li key={bill.id} className="rounded-lg border p-2 text-sm">
          <p>{date.format(new Date(bill.createdAt))} · {bill.kind === 'addon' ? 'Zusatzkontingent' : 'Mehrverbrauch'} · {number.format(bill.units)} E-Mails · {formatCents(bill.amountCents)} ·
            {' '}{bill.status === 'paid' ? 'Bezahlt' : bill.status === 'expired' ? 'Abgelaufen' : 'Offen'}</p>
          {bill.periodEndsAt && <p>Gültig bis {date.format(new Date(bill.periodEndsAt))}</p>}
          {bill.status === 'pending' && data.enabled && <button type="button" className="underline" disabled={checkout.isPending}
            onClick={() => checkout.mutate(bill.id)}>Checkout öffnen oder Status prüfen</button>}
        </li>)}</ul>
      </section>}
    </div>}
  </Panel>;
}
