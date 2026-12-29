import { useEffect, useState } from 'react';
import { Link, useRoute } from 'wouter';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { formatCents } from '@/lib/format';
import { errorText } from '@/lib/api';

const labels: Record<string, string> = {
  setup: 'Zahlungsmethode noch nicht bestätigt', ready: 'Test-Zahlungsmethode hinterlegt. Belastung erst nach Admin-Freigabe.',
  queued: 'Freigegeben. Testzahlung wird ausgelöst.', processing: 'Testzahlung wird verarbeitet.',
  action_required: 'Stripe benötigt eine zusätzliche Bestätigung.', failed: 'Die Testzahlung ist fehlgeschlagen.',
  paid: 'Testzahlung bestätigt. Der Betriebszugang ist freigeschaltet.', review: 'Testzahlung muss geprüft werden.',
};
type Plan = { code: string; name: string; amountCents: number; locationLimit: number; emailLimit: number | null };
type Payment = { scheduledBilling?: boolean; freePeriodEndsAt?: string; firstDueAt?: string; sepaNoticeSentAt?: string; subscriptionCancelledAt?: string; planCode: string; amountCents: number; method: 'card' | 'sepa_debit'; status: string; renewalConsentAt?: string | null };
type Reply = { enabled: boolean; scheduledBillingAvailable?: boolean; renewalAvailable?: boolean; plans: Plan[]; payment?: Payment; applicationStatus: string };
type StripeActionResult = Promise<{ error?: { message?: string } }>;
type StripeFactory = (key: string) => {
  handleNextAction: (args: { clientSecret: string }) => StripeActionResult;
  confirmCardPayment: (secret: string, args: { payment_method: string }) => StripeActionResult;
};
let stripeLoader: Promise<StripeFactory> | undefined;
function loadStripe(): Promise<StripeFactory> {
  const available = () => (window as Window & { Stripe?: StripeFactory }).Stripe;
  if (available()) return Promise.resolve(available()!);
  stripeLoader ??= new Promise<StripeFactory>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://js.stripe.com/v3/';
    script.onload = () => available() ? resolve(available()!) : reject(new Error('Stripe konnte nicht geladen werden.'));
    script.onerror = () => { script.remove(); reject(new Error('Stripe konnte nicht geladen werden.')); };
    document.head.appendChild(script);
  }).catch((error: unknown) => { stripeLoader = undefined; throw error; });
  return stripeLoader;
}

export default function BusinessApplicationPayment() {
  const [, params] = useRoute('/betriebsantrag/zahlung/:id');
  const path = '/api/business-applications/' + params?.id + '/payment';
  const [sessionId] = useState(() => new URLSearchParams(location.search).get('session_id'));
  const [planCode, setPlanCode] = useState('');
  const [method, setMethod] = useState<'card' | 'sepa_debit'>('card');
  const [accepted, setAccepted] = useState(false);
  const [renewals, setRenewals] = useState(false);
  const generate =useState(() => crypto.randomUUID())[0];
  const info = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Reply>(path, signal),
    refetchInterval: (query) => ['queued', 'processing', 'action_required'].includes(query.state.data?.payment?.status ?? '') ? 5000 : false });
  const confirmation = useQuery({ queryKey: [path, 'confirm', sessionId], enabled: !!sessionId, retry: false,
    queryFn: async () => {
      await sendBookingData(path + '/complete', { sessionId });
      return true;
    } });
  useEffect(() => {
    if (confirmation.data) {
      history.replaceState(history.state, '', location.pathname);
      void info.refetch();
    }
  }, [confirmation.data, info.refetch]);
  const start = useMutation({ mutationFn: (plan: Pick<Plan, 'code' | 'amountCents'>) => sendBookingData<{ url: string }>(
    path + '/setup', { planCode: plan.code, expectedAmountCents: plan.amountCents,
      method: info.data?.payment?.method ?? method, requestId: generate, acceptFirstPaymentAfterApproval: true,
      acceptScheduledBilling: (info.data?.payment ? info.data.payment.scheduledBilling : info.data?.scheduledBillingAvailable) ? true : undefined,
      acceptTestRenewals: (info.data?.payment ? !!info.data.payment.renewalConsentAt : renewals) ? true : undefined }),
    onSuccess: ({ url }) => location.assign(url),
  });
  const confirm = useMutation({ mutationFn: async () => {
    const next = await sendBookingData<{ publishableKey: string; clientSecret?: string; confirmMethod?: string }>(path + '/recover');
    if (!next.clientSecret) return;
    if (!next.publishableKey.startsWith('pk_test_')) throw new Error('Stripe-Testschlüssel erforderlich.');
    const stripe = (await loadStripe())(next.publishableKey);
    const result = await (next.confirmMethod
      ? stripe.confirmCardPayment(next.clientSecret, { payment_method: next.confirmMethod })
      : stripe.handleNextAction({ clientSecret: next.clientSecret }));
    if (result.error) throw new Error('Die Testzahlung konnte nicht bestätigt werden.');
    await sendBookingData(path + '/recover');
  }, onSettled: () => info.refetch() });
  const cancel = useMutation({
    mutationFn: () => sendBookingData(path + '/cancel-scheduled'),
    onSuccess: () => info.refetch(),
  });
  const payment = info.data?.payment;
  const scheduled = payment ? payment.scheduledBilling : info.data?.scheduledBillingAvailable;
  const billingDate = (value: string) => new Date(value).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' });
  const plan = payment ? { code: payment.planCode, amountCents: payment.amountCents } : info.data?.plans.find((item) => item.code === planCode);
  const canSetUp = info.data?.enabled && info.data.applicationStatus === 'submitted' && (!payment || payment.status === 'setup');
  const error = confirmation.error ?? info.error ?? start.error ?? confirm.error ?? cancel.error;
  return <main className="mx-auto max-w-3xl space-y-4 px-5 py-10">
    <Link href="/konto" className="underline">Zu meinen Anträgen</Link>
    <Panel title="Tarif und Test-Zahlungsmethode">
      {(info.isPending || (sessionId && confirmation.isPending)) && <p role="status">Zahlungsstatus wird geprüft …</p>}
      {info.data && !info.data.enabled && !payment && <p>Der Stripe-Testmodus ist in dieser Umgebung nicht eingerichtet.</p>}
      {payment && <p role="status" className="mb-3">{payment.status === 'cancelled' ? 'Kostenlos gekündigt' : scheduled && payment.status === 'queued' ? 'Erste Testzahlung eingeplant' : labels[payment.status] ?? payment.status} · {formatCents(payment.amountCents)}</p>}
      {payment?.freePeriodEndsAt && <p>Kostenlose Kündigung bis {billingDate(payment.freePeriodEndsAt)}.</p>}
      {payment?.firstDueAt && payment.status !== 'cancelled' && <p>Erste Testabbuchung frühestens am {billingDate(payment.firstDueAt)}.</p>}
      {payment?.method === 'sepa_debit' && payment.freePeriodEndsAt && payment.status !== 'cancelled' &&
        <p>{payment.sepaNoticeSentAt ? 'Erste SEPA-Vorabinformation erfasst.' : 'SEPA-Vorabinformation ausstehend.'}</p>}
      {payment?.subscriptionCancelledAt && payment.status !== 'cancelled' && <p>Kündigung zum Ende des bezahlten Zeitraums vorgemerkt.</p>}
      {payment?.freePeriodEndsAt && !payment.subscriptionCancelledAt && <PrimaryButton type="button" testId="cancel-scheduled-billing"
        pending={cancel.isPending} onClick={() => { if (window.confirm('Betriebsabo kündigen?')) cancel.mutate(); }}>Abo kündigen</PrimaryButton>}
      {canSetUp && !(sessionId && confirmation.isPending) && <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (plan && accepted) start.mutate(plan);
      }}>
        {!payment && <>
          <Field id="test-billing-plan" label="Tarif für den ersten Monat">
            <select id="test-billing-plan" className={inputCls} required value={planCode}
              onChange={(event) => { setPlanCode(event.target.value); setAccepted(false); }}>
              <option value="">Tarif wählen</option>
              {info.data?.plans.map((item) => <option key={item.code} value={item.code}>{item.name} · {formatCents(item.amountCents)} · {item.locationLimit} {item.locationLimit === 1 ? 'Standort' : 'Standorte'}{item.emailLimit !== null && ' · ' + item.emailLimit.toLocaleString('de-DE') + ' E-Mails'}</option>)}
            </select>
          </Field>
          <p className="text-sm">Starter umfasst Betriebsprofil und Terminverwaltung. Professional ergänzt erweiterte Berichte und Marketing. Enterprise wird individuell angeboten.</p>
          <Field id="test-billing-method" label="Zahlungsmethode">
            <select id="test-billing-method" className={inputCls} value={method} onChange={(event) => {
              setMethod(event.target.value === 'sepa_debit' ? 'sepa_debit' : 'card'); setAccepted(false);
            }}>
              <option value="card">Karte (z. B. Mastercard)</option><option value="sepa_debit">SEPA-Lastschrift</option>
            </select>
          </Field>
        </>}
        {plan && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" required
          checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
          {scheduled
            ? <>Ich autorisiere eine Stripe-Testzahlung über {formatCents(plan.amountCents)} für den ersten Tarifmonat. Die ersten sieben Tage ab Freigabe sind kostenlos kündbar. Bei SEPA erfolgt der erste Einzug frühestens sieben Tage nach der Vorabinformation.</>
            : <>Ich autorisiere nach der Admin-Freigabe eine einmalige Stripe-Testzahlung über {formatCents(plan.amountCents)} für den ersten Tarifmonat.</>}
        </label>}
        {plan && !payment && info.data?.renewalAvailable && <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={renewals} onChange={(event) => setRenewals(event.target.checked)} />
          Ich erlaube zusätzlich automatische Stripe-Testzahlungen in Höhe von {formatCents(plan.amountCents)} monatlich zum Periodenende bis zur Kündigung oder Tarifänderung.
        </label>}
        {payment?.renewalConsentAt && <p className="text-sm">Automatische Testverlängerung wurde bei der Einrichtung autorisiert.</p>}
        <PrimaryButton pending={start.isPending} disabled={!plan || !accepted} testId="stripe-test-setup">Test-Zahlungsmethode bei Stripe hinterlegen</PrimaryButton>
      </form>}
      {payment?.status === 'action_required' && <PrimaryButton type="button" onClick={() => confirm.mutate()}
        pending={confirm.isPending} testId="stripe-test-payment-confirm">Testzahlung bestätigen</PrimaryButton>}
      <FormStatus error={error ? errorText(error) : undefined} />
    </Panel>
  </main>;
}
