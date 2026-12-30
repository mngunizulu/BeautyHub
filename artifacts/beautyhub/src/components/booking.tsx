import { recordSiteEvent } from '@/lib/site-statistics';
import { useAccountDomain } from "@/lib/account-domain";
import { BookingPaymentStatus, type PaymentSummary } from '@/components/booking-payment-status';
import { useLanguage } from '@/lib/language';
import { useEffect, useId, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch, getListMyPaymentMethodsQueryKey, type BusinessDetail, type MyAppointmentPaymentHistory } from '@workspace/api-client-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Link } from 'wouter';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText, statusOf } from '@/lib/api';
import { formatCents } from '@/lib/format';
import {
  appointmentLabel, dateInZone, getBookingData, myBookingsKey, sendBookingData, statusLabel,
  noShowAuthorizationVersion, type Availability, type Booking, type BookingCartBundle, type QuoteLine, type SelectionItem, type Slot,
} from '@/lib/booking';

export function SalonBooking({ business, bundle, removeBundle }: {
  business: BusinessDetail; bundle?: BookingCartBundle; removeBundle?: () => void;
}) {
  const { t } = useLanguage();
  const auth = useAuth();
  const domain = useAccountDomain();
  const [items, setItems] = useState<SelectionItem[]>([]);
  const [date, setDate] = useState(dateInZone(business.timezone));
  const services = business.services.filter((item) => item.onlineBooking);
  const groups = new Map<string | null, typeof services>();
  for (const service of services) {
    const name = service.groupName ?? null;
    const group = groups.get(name) ?? [];
    group.push(service);
    groups.set(name, group);
  }
  const selectedServices = items.flatMap(({ serviceId, variantId }) => {
    const service = services.find(({ id }) => id === serviceId);
    if (!service) return [];
    const variant = service.variants?.find(({ id }) => id === variantId);
    return [{ name: service.name, variantName: variant?.name ?? null,
      priceCents: variant?.isAddOn ? service.priceCents + variant.priceCents : variant?.priceCents ?? service.priceCents,
      durationMinutes: variant?.isAddOn ? service.durationMinutes + variant.durationMinutes : variant?.durationMinutes ?? service.durationMinutes }];
  });
  if (domain.data?.domain === "business") return <p>{t("Für private Buchungen verwende bitte dein Privatkonto.", "Use your personal account to book appointments.")}</p>;
  if (auth.userId && !domain.data) return null;
  if (!services.length && !bundle) return null;
  return (
    <Panel title={t("Termin buchen", "Book an appointment")} className="mobile-workflow-panel">
      {bundle ? <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="[overflow-wrap:anywhere]">{t('Paket im Warenkorb', 'Bundle in cart')} · <strong>{bundle.name}</strong></p>
        <button type="button" className="underline" onClick={removeBundle}>{t('Paket entfernen', 'Remove bundle')}</button>
      </div> : <fieldset className="min-w-0 space-y-2">
        <legend className="mb-3 font-medium">{t("Leistungen auswählen", "Select services")}</legend>
        {[...groups].map(([name, group]) => <details key={name ?? ''} open className="rounded-lg border border-border px-3 py-2">
          <summary className="min-h-11 cursor-pointer py-2 font-medium [overflow-wrap:anywhere]">{name ?? 'Weitere Leistungen'}</summary>
          <div className="mt-2 space-y-3">{group.map((service) => {
          const selected = items.find((item) => item.serviceId === service.id);
          return <div key={service.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <label className="flex min-h-11 min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
              <input type="checkbox" className="size-4 shrink-0" checked={!!selected} disabled={!selected && items.length >= 12}
                onChange={() => setItems(selected ? items.filter(({ serviceId }) => serviceId !== service.id) : [...items, { serviceId: service.id }])} />
              {service.name}
            </label>
            <span className="text-sm text-muted-foreground">{formatCents(service.priceCents)} · {service.durationMinutes} Min.</span>
            {service.description && <span className="w-full text-sm text-muted-foreground [overflow-wrap:anywhere]">{service.description}</span>}
            {selected && !!service.variants?.length && (
              <select className="w-full min-w-0 max-w-full rounded-lg border border-border bg-background p-2 sm:w-auto" aria-label={`Variante für ${service.name}`}
                value={selected.variantId ?? ''} onChange={(e) => setItems(items.map((item) => item.serviceId === service.id
                  ? { serviceId: item.serviceId, variantId: e.target.value || undefined } : item))}>
                <option value="">{t("Standard", "Standard")}</option>
                {service.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name} · {variant.isAddOn ? '+' : ''}{formatCents(variant.priceCents)}</option>)}
              </select>
            )}
          </div>;
          })}</div>
        </details>)}
      </fieldset>}
      {(bundle || items.length > 0) && <BookSelection key={bundle?.id ?? JSON.stringify(items)} business={business} items={items}
        bundle={bundle} signedIn={!!auth.userId} date={date} setDate={setDate} selectedServices={bundle?.items ?? selectedServices} />}
    </Panel>
  );
}

function SlotPicker({ slots, zone, selected, onChange }: { slots: Slot[]; zone: string; selected: string; onChange: (slot: string) => void }) {
  const { language, t } = useLanguage();
  const id = useId();
  const format = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone });
  const offset = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone, timeZoneName: 'shortOffset' });
  const times = slots.map((slot) => format.format(new Date(slot.startsAt)));
  return <Field id={id} label={t("Verfügbare Termine", "Available times")}>
    <Select value={selected} onValueChange={onChange}>
      <SelectTrigger id={id} className="market-slot h-11 min-w-0 w-full"><SelectValue placeholder={t("Termin auswählen", "Choose a time")} /></SelectTrigger>
      <SelectContent collisionPadding={12} className="max-w-[var(--radix-select-content-available-width)]" style={{ maxHeight: 'min(18rem, var(--radix-select-content-available-height))' }}>
      {slots.map((slot, index) => {
        const sameClock = slots.filter((entry, other) => other !== index && times[other] === times[index]);
        const folded = sameClock.some((entry) => entry.startsAt !== slot.startsAt);
        const needsStaff = sameClock.some((entry) => entry.startsAt === slot.startsAt);
        return <SelectItem key={slotKey(slot)} value={slotKey(slot)} className="min-h-11 whitespace-normal [overflow-wrap:anywhere] sm:min-h-8" data-slot-key={slotKey(slot)}>
          {folded ? offset.format(new Date(slot.startsAt)) : times[index]}
          {needsStaff ? ` · ${slot.mixed ? 'Mehrere Fachkräfte' : slot.employeeName}` : ''}
        </SelectItem>;
      })}
      </SelectContent>
    </Select>
  </Field>;
}

function AvailableDays({ endpoint, items, bundleId, date, busy, chooseDate }: {
  endpoint: string; items?: SelectionItem[]; bundleId?: string; date: string; busy: boolean; chooseDate: (date: string) => void;
}) {
  const { language, t } = useLanguage();
  const calendarDate = new Intl.DateTimeFormat(language, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const spokenDate = new Intl.DateTimeFormat(language, { dateStyle: "full", timeZone: "UTC" });
  const [weekStart, setWeekStart] = useState(() => date);
  const availableDates = useQuery({
    queryKey: [endpoint, 'available-dates', items, bundleId, weekStart],
    queryFn: () => sendBookingData<{ date: string; available: boolean }[]>(endpoint, { ...(bundleId ? { bundleId } : items ? { items } : {}), from: weekStart }),
  });
  const showNextDays = () => {
    const next = new Date(weekStart + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + 7);
    setWeekStart(next.toISOString().slice(0, 10));
  };
  const calendarStatus = availableDates.isError ? t("Der Kalender konnte nicht geladen werden.", "The calendar could not load.")
    : availableDates.isPending ? t("Verfügbare Tage werden geladen …", "Loading available dates…")
      : availableDates.data?.some((entry) => entry.available) ? t("Verfügbare Tage wurden geladen.", "Available dates loaded.")
        : t("In dieser Woche sind keine Tage verfügbar.", "No dates are available this week.");
  return <section aria-label={t("Kalender verfügbarer Tage", "Calendar of available dates")} className="space-y-2">
      <button type="button" className="min-h-11 text-sm underline" onClick={showNextDays}>{t("nächsten 7 Tage", "Next 7 days")}</button>
      <p role="status" aria-atomic="true" className="text-sm">
        {t("Sieben Tage ab", "Seven days starting")} {spokenDate.format(new Date(weekStart))}. {calendarStatus}
      </p>
      {availableDates.isError && <button type="button" className="underline" onClick={() => availableDates.refetch()}>{t("Kalender erneut laden", "Reload calendar")}</button>}
      <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">{availableDates.data?.map((entry) => (
        <button key={entry.date} type="button" disabled={!entry.available} aria-disabled={busy || undefined}
          aria-label={spokenDate.format(new Date(entry.date))}
          aria-pressed={date === entry.date} className="market-day min-h-11 min-w-0 rounded-md border border-border px-2 py-1 text-sm disabled:opacity-50 aria-disabled:opacity-50"
          onClick={() => {
            if (busy) return;
            chooseDate(entry.date);
          }}>
          {calendarDate.format(new Date(entry.date))}
        </button>
      ))}</div>
    </section>;
}

const slotKey = (slot: Slot) => `${slot.employeeId}/${slot.startsAt}`;
const feeLabel = (type: 'fixed' | 'percentage', value: number, priceCents?: number) => {
  if (type === 'fixed') return formatCents(value);
  return priceCents === undefined ? `${value} %` : `${formatCents(Math.round(priceCents * value / 100))} (${value} %)`;
};

function BookSelection({ business, items, bundle, signedIn, date, setDate, selectedServices }: {
  business: BusinessDetail; items: SelectionItem[]; bundle?: BookingCartBundle; signedIn: boolean; date: string; setDate: (date: string) => void; selectedServices: QuoteLine[];
}) {
  const { language, t } = useLanguage();
  const qc = useQueryClient();
  const [selected, setSelected] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [appointmentNote, setAppointmentNote] = useState('');
  const [feeConsent, setFeeConsent] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [voucher, setVoucher] = useState<{ scope: string; code: string; dueCents: number }>();
  const [voucherPendingScope, setVoucherPendingScope] = useState<string>();
  const base = `/api/businesses/${business.slug}`;
  const methodsKey = getListMyPaymentMethodsQueryKey();
  const methods = useQuery({
    queryKey: [...methodsKey, business.slug], enabled: signedIn,
    queryFn: ({ signal }) => getBookingData<{ id: string; provider: string; status: string }[]>(
      '/api/me/payment-methods?bookingSlug=' + encodeURIComponent(business.slug), signal),
  });

  const setupPayment = useMutation({
    mutationFn: () => sendBookingData('/api/me/payment-methods/simulated'),
    onSuccess: () => qc.invalidateQueries({ queryKey: methodsKey }),
  });
  const search = useMutation({ mutationFn: (requestedDate: string) => sendBookingData<Availability>(`${base}/availability`, { date: requestedDate, ...(bundle ? { bundleId: bundle.id } : { items }) }), onSuccess: () => recordSiteEvent('availability_checked') });
  const waitlist = useMutation({ mutationFn: () => sendBookingData(`${base}/waitlist`, { date }) });
  const confirm = useMutation({
    mutationFn: ({ slot, result }: { slot: Slot; result: Availability }) => sendBookingData<Booking>(`${base}/bookings`, {
      employeeId: slot.employeeId, startsAt: slot.startsAt, idempotencyKey: key,
      autoAssign: !professionalId && result.professionalChoice?.any && !slot.mixed ? true : undefined,
      ...(result.bundle ? { bundleId: result.bundle.id, bundleVersion: result.bundle.version,
        voucherCode: appliedVoucher?.code, expectedDueCents: appliedVoucher?.dueCents ?? result.bundle.priceCents } : { items }),
      policyVersion: result.policy?.version, expectedPriceCents: result.bundle?.priceCents ?? slot.quote?.priceCents ?? result.quote.priceCents,
      paymentMethodId: needsCard ? paymentMethod?.id : undefined, acceptPolicy: accepted, expectedEndsAt: slot.endsAt, appointmentNote: appointmentNote.trim() || undefined,
      noShowConsent: stripeCards && needsNoShowMethod && feeConsent === feeConsentKey
        ? { amountCents: noShowFeeCents, version: noShowAuthorizationVersion } : undefined,
      expectedProfessionals: slot.mixed ? slot.quote?.items.map((line) => line.employeeId) : undefined,
    }),
    onSuccess: () => { recordSiteEvent('booking_confirmed'); return qc.invalidateQueries({ queryKey: myBookingsKey }); },
    onError: (error) => {
      recordSiteEvent('booking_failed');
      if (statusOf(error) !== 409) return;
      setSelected(''); setAccepted(false); setVoucher(undefined); setKey(crypto.randomUUID());
      void qc.invalidateQueries({ queryKey: [`${base}/available-dates`, 'available-dates'] });
      search.mutate(date);
    },
  });
  const chooseDate = (next: string) => {
    setDate(next); setSelected(''); setProfessionalId(''); setAccepted(false); setVoucher(undefined);
    waitlist.reset(); confirm.reset(); setKey(crypto.randomUUID());
    if (/^\d{4}-\d{2}-\d{2}$/.test(next) && next >= dateInZone(business.timezone)) search.mutate(next);
    else search.reset();
  };
  const result = search.data;
  const professionals = [...new Map(result?.slots.filter((entry) => !entry.mixed).map((entry) => [entry.employeeId, entry])).values()];
  const eligibleSlots = result?.slots.filter((entry) => !professionalId || (!entry.mixed && entry.employeeId === professionalId)) ?? [];
  const automatic = !professionalId && !!result?.professionalChoice?.any;
  const uniqueSlots = new Map<string, Slot>();
  if (automatic) for (const entry of eligibleSlots) {
    if (!uniqueSlots.has(entry.startsAt)) uniqueSlots.set(entry.startsAt, entry);
  }
  const shownSlots = automatic ? [...uniqueSlots.values()] : eligibleSlots;
  const slot = shownSlots.find((entry) => slotKey(entry) === selected);
  const lines = slot?.quote?.items ?? selectedServices;
  const total = result?.bundle?.priceCents ?? bundle?.priceCents ?? slot?.quote?.priceCents ?? lines.reduce((sum, line) => sum + line.priceCents, 0);
  const noShowFeeCents = result?.policy ? result.policy.noShowFeeType === 'fixed' ? result.policy.noShowFeeValue
    : Math.round(total * result.policy.noShowFeeValue / 100) : 0;
  const lateFeeCents = result?.policy ? result.policy.lateFeeType === 'fixed' ? result.policy.lateFeeValue
    : Math.round(total * result.policy.lateFeeValue / 100) : 0;
  const needsPolicyAcceptance = lateFeeCents > 0 || noShowFeeCents > 0;
  const needsCard = result?.cardRequired ?? noShowFeeCents > 0;
  const needsNoShowMethod = needsCard && noShowFeeCents > 0;
  const stripeCards = !!result?.stripeCustomerCards;
  const paymentMethod = methods.data?.find(({ provider, status }) =>
    status === 'active' && (stripeCards ? provider === 'stripe-test-customer-card' || provider.startsWith('stripe-test-booking-card:') : provider === 'beautyhub-simulated'));
  const feeConsentKey = JSON.stringify([selected, result?.policy?.version, noShowFeeCents]);
  const voucherScope =`${result?.bundle?.version}/${selected}/${total}`;
  const appliedVoucher = voucher?.scope === voucherScope ? voucher : undefined;
  const treatmentMinutes = lines.reduce((sum, line) => sum + line.durationMinutes, 0);
  if (confirm.isSuccess) return <div className="mt-4 space-y-2" role="status">
    <p>{t("Termin bestätigt.", "Appointment confirmed.")} <Link className="underline" href="/konto">{t("Meine Termine", "My appointments")}</Link></p>
    {confirm.data.bundleCheckout && <p>{t('Offen zur Zahlung vor Ort', 'Balance due in person')} · {formatCents(confirm.data.bundleCheckout.dueCents, language)}</p>}
    {confirm.data.bundleCheckout?.voucher?.remainingGiftCents != null && <p>
      {t('Verbleibendes Gutscheinguthaben', 'Remaining voucher balance')} · {formatCents(confirm.data.bundleCheckout.voucher.remainingGiftCents, language)}
    </p>}
  </div>;
  return <div className="market-booking-grid mt-5 grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-4">
      <AvailableDays endpoint={`${base}/available-dates`} items={bundle ? undefined : items} bundleId={bundle?.id} date={date}
        busy={search.isPending || confirm.isPending || waitlist.isPending} chooseDate={chooseDate} />
      <Field id="booking-date" label={t("Terminkalender", "Appointment calendar")}>
        <input type="date" id="booking-date" className={inputCls} value={date} min={dateInZone(business.timezone)}
          disabled={confirm.isPending || waitlist.isPending}
          onChange={(e) => chooseDate(e.target.value)} />
      </Field>
      <PrimaryButton type="button" testId="booking-search" pending={search.isPending} disabled={!date || confirm.isPending || waitlist.isPending}
        onClick={() => chooseDate(date)}>{t("Verfügbarkeit prüfen", "Check availability")}</PrimaryButton>
      <p role="status" className="sr-only">
        {search.isPending ? t("Termine werden gesucht …", "Looking for appointments…") : result?.slots.length ? t("Termine gefunden.", "Appointments found.") : ''}
      </p>
      {result && <>
        {result.professionalChoice?.individual && professionals.length > 0 && <Field id="booking-professional" label={t("Fachkraft", "Professional")}>
          <select id="booking-professional" className={inputCls} value={professionalId} onChange={(event) => {
            setProfessionalId(event.target.value); setSelected(''); setAccepted(false); setKey(crypto.randomUUID());
          }}>
            <option value="">{result.professionalChoice.any ? t("Beliebige verfügbare Fachkraft", "Any available professional") : t("Bitte auswählen", "Please select")}</option>
            {professionals.map((entry) => <option key={entry.employeeId} value={entry.employeeId}>{entry.employeeName}{entry.professionalTitle ? ` · ${entry.professionalTitle}` : ''}</option>)}
          </select>
        </Field>}
        {!automatic && slot?.professionalPhotoUrl && !slot.mixed && <img src={slot.professionalPhotoUrl} alt={slot.employeeName} referrerPolicy="no-referrer"
          className="h-16 w-16 rounded-full object-cover" />}
        {shownSlots.length ? <SlotPicker slots={shownSlots} zone={business.timezone} selected={selected}
          onChange={(value) => {
            const choice = shownSlots.find((entry) => slotKey(entry) === value);
            if (choice && result.professionalChoice?.individual && !result.professionalChoice.any && !professionalId) setProfessionalId(choice.employeeId);
            setSelected(value); setAccepted(false); confirm.reset(); setKey(crypto.randomUUID());
          }} />
          : <p role="status">{t("An diesem Tag sind keine Termine verfügbar.", "No appointments are available on this date.")}</p>}
        {!signedIn ? <Link className="underline" href={`/sign-in?redirect_url=${encodeURIComponent(`/salons/${business.slug}`)}`}>{t("Anmelden zum Buchen", "Sign in to book")}</Link>
          : !result.slots.length ? (!bundle && <PrimaryButton type="button" testId="booking-waitlist" pending={waitlist.isPending}
            disabled={waitlist.isSuccess} onClick={() => waitlist.mutate()}>{waitlist.isSuccess ? t("Auf der Warteliste", "On the waiting list") : t("Auf die Warteliste setzen", "Join the waiting list")}</PrimaryButton>)
          : result.policy && <>
            <p>{t("Du bezahlst die Behandlung vor Ort.", "You pay for the treatment at the venue.")}</p>
            {needsCard && (paymentMethod ? <p>{stripeCards ? paymentMethod.provider.startsWith('stripe-test-booking-card:') ? t('Testkarte für diese Buchung bereit.', 'Test card ready for this booking.') : t('Stripe-Testkarte hinterlegt.', 'Stripe test card saved.')
              : t("Simulierte Zahlungsmethode hinterlegt.", "Simulated payment method saved.")}</p>
              : stripeCards ? <Link className="underline" href={'/konto?buchung=' + encodeURIComponent(business.slug) + '#zahlungsmethoden'}>{t('Testkarte für die Buchung hinterlegen', 'Set up a test card for this booking')}</Link>
              : methods.isError ? <button type="button" className="underline" onClick={() => methods.refetch()}>{t("Zahlungsmethoden erneut laden", "Reload payment methods")}</button>
              : <PrimaryButton type="button" testId="setup-simulated-payment" pending={setupPayment.isPending} disabled={methods.isPending}
                onClick={() => setupPayment.mutate()}>{t("Simulierte Zahlungsmethode hinterlegen", "Add a simulated payment method")}</PrimaryButton>)}
            <FormStatus error={setupPayment.error ? errorText(setupPayment.error) : null} />
            <Field id="appointment-note" label={t("Hinweis zum Termin (optional)", "Note for the appointment (optional)")}>
              <textarea id="appointment-note" className={inputCls} maxLength={500} value={appointmentNote}
                onChange={(event) => { setAppointmentNote(event.target.value); setKey(crypto.randomUUID()); }} />
            </Field>
            {stripeCards && needsNoShowMethod && !!slot && <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" data-testid="accept-no-show-fee" checked={feeConsent === feeConsentKey}
                onChange={(event) => { setFeeConsent(event.target.checked ? feeConsentKey : ''); setKey(crypto.randomUUID()); }} />
              <span>{t('Ich autorisiere im Testmodus für diesen Termin eine Gebühr von', 'I authorize a test-mode fee of')}
                {' '}{formatCents(noShowFeeCents, language)}{' '}{t('bei Nichterscheinen.', 'for missing this appointment.')}</span>
            </label>}
            {needsPolicyAcceptance ? <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1 size-4 shrink-0" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
              <span>{t("Ich akzeptiere die Stornierungsbedingungen. Frist:", "I accept the cancellation terms. Notice:")} {result.policy.noticeHours} {t("Stunden.", "hours.")}
                {' '}{t("Online-Umbuchung: bis", "Online rescheduling: up to")} {Math.max(result.policy.noticeHours, result.policy.rescheduleNoticeHours ?? 0)} {t("Stunden vor Terminbeginn.", "hours before the appointment.")}
                {result.policy.lateFeeValue > 0 && <> {t("Späte Stornierung:", "Late cancellation:")} {feeLabel(result.policy.lateFeeType, result.policy.lateFeeValue, slot ? total : undefined)}.</>}
                {result.policy.noShowFeeValue > 0 && <> {t("Nichterscheinen:", "No-show:")} {feeLabel(result.policy.noShowFeeType, result.policy.noShowFeeValue, slot ? total : undefined)}.</>}
                {result.policy.exceptions && ` ${result.policy.exceptions}`}</span>
            </label> : <p className="text-sm">{result.policy.noticeHours > 0
              ? t(`Bitte storniere deinen Termin möglichst mindestens ${result.policy.noticeHours} Stunden vorher, wenn du ihn nicht wahrnehmen kannst.`,
                `If you cannot attend, please cancel at least ${result.policy.noticeHours} hours before your appointment whenever possible.`)
              : t('Bitte storniere deinen Termin, wenn du ihn nicht wahrnehmen kannst.', 'Please cancel your appointment if you cannot attend.')}</p>}
          </>}
      </>}
      <FormStatus error={search.error || confirm.error || waitlist.error ? errorText(search.error ?? confirm.error ?? waitlist.error) : null} />
    </div>
    <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <section aria-label={t("Warenkorb", "Cart")} className="market-detail-card min-w-0 space-y-3 rounded-2xl p-4 [overflow-wrap:anywhere] sm:p-5">
        <p className="font-medium">{lines.length === 1 ? t('1 ausgewählte Leistung', '1 selected service') : t(`${lines.length} ausgewählte Leistungen`, `${lines.length} selected services`)}</p>
        <ul className="space-y-1 text-sm">{lines.map((line, index) =>
          <li key={index}>{[line.name, line.variantName, automatic && !slot?.mixed ? undefined : line.professionalName, `${line.durationMinutes} Min.`, (bundle ? undefined : formatCents(line.priceCents, language))].filter(Boolean).join(' · ')}</li>)}</ul>
        <p>{bundle ? t('Paketpreis', 'Bundle price') : slot ? t('Endbetrag', 'Total') : t('Standardpreis', 'Standard price')} · {formatCents(total, language)} · {treatmentMinutes} {t("Min. Behandlung", "min treatment")}
          {slot?.quote && ` · ${slot.quote.occupiedMinutes} ${t("Min. inkl. Puffer", "min incl. buffers")}`}</p>
        {slot && <div className="text-sm">
          <p>{business.name} · {business.address}, {business.postalCode} {business.city}</p>
          <p>{appointmentLabel(slot.startsAt, business.timezone, language)} {t("bis", "to")} {appointmentLabel(slot.endsAt, business.timezone, language)}</p>
        </div>}
        {bundle && signedIn && slot && result?.bundle && <PackageVoucherPreview key={voucherScope}
          endpoint={`${base}/booking-bundles/${bundle.id}/voucher-preview`} priceCents={total} disabled={confirm.isPending} onPending={(pending) => setVoucherPendingScope((current) =>
            pending ? voucherScope : current === voucherScope ? undefined : current)}
          refreshPrice={() => chooseDate(date)} updateVoucher={(value) => {
            setVoucher(value ? { ...value, scope: voucherScope } : undefined);
            setAccepted(false); setKey(crypto.randomUUID());
          }} />}
        {signedIn && result?.slots.length && result.policy ? <div className="space-y-2 border-t border-border pt-3">
          {bundle && <p>{t('Zahlung vor Ort', 'Pay in person')} · {formatCents(appliedVoucher?.dueCents ?? total, language)}</p>}
          <PrimaryButton type="button" testId="booking-confirm" pending={confirm.isPending}
              disabled={!slot || (needsPolicyAcceptance && !accepted) || (needsCard && (!paymentMethod || (stripeCards && needsNoShowMethod && feeConsent !== feeConsentKey))) || (!!bundle && (!result.bundle || voucherPendingScope === voucherScope))}
              onClick={() => { if (slot) confirm.mutate({ slot, result }); }}>
            {bundle ? t('Paket verbindlich buchen', 'Confirm bundle booking') : t("Termin bestätigen", "Confirm appointment")}
          </PrimaryButton>
        </div> : null}
      </section>
    </div>
  </div>;
}

type VoucherPreview = { priceCents: number; discountCents: number; dueCents: number; remainingGiftCents: number | null };

function PackageVoucherPreview({ endpoint, priceCents, refreshPrice, disabled, updateVoucher, onPending }: {
  endpoint: string; priceCents: number; refreshPrice: () => void; disabled: boolean;
  updateVoucher: (value?: { code: string; dueCents: number }) => void;
  onPending: (pending: boolean) => void;
}) {
  const { t, language } = useLanguage();
  const id = useId();
  const [code, setCode] = useState('');
  const check = useMutation({
    mutationFn: (value: string) => sendBookingData<VoucherPreview>(endpoint, { code: value, expectedPriceCents: priceCents }),
    onSuccess: (preview, code) => updateVoucher({ code, dueCents: preview.dueCents }),
    onSettled: () => onPending(false),
  });
  const result = check.data;
  return <form className="space-y-2 border-t border-border pt-3" onSubmit={(event) => {
    event.preventDefault();
    if (!disabled) { onPending(true); check.mutate(code.trim()); }
  }}>
    <Field id={id} label={t('Gutscheincode', 'Voucher code')}>
      <input id={id} className={inputCls} value={code} maxLength={32} autoComplete="off" disabled={disabled || check.isPending}
        onChange={(event) => { setCode(event.target.value); check.reset(); updateVoucher(); }} />
    </Field>
    <div className="flex flex-wrap gap-3">
      <PrimaryButton testId="check-package-voucher" pending={check.isPending}
        disabled={disabled || check.isPending || code.trim().length < 4}>{t('Gutschein prüfen', 'Check voucher')}</PrimaryButton>
      {!!code && <button type="button" className="underline" disabled={disabled || check.isPending}
        onClick={() => { setCode(''); check.reset(); updateVoucher(); }}>{t('Gutschein entfernen', 'Remove voucher')}</button>}
    </div>
    <FormStatus error={check.error ? errorText(check.error) : null} />
    {statusOf(check.error) === 409 && <button type="button" className="underline" onClick={refreshPrice}>
      {t('Paketpreis und Termin neu prüfen', 'Refresh bundle price and availability')}
    </button>}
    {result && <dl className="grid gap-1 text-sm" aria-live="polite">
      <div><dt>{t('Gutscheinabzug', 'Voucher deduction')}</dt><dd>{formatCents(result.discountCents, language)}</dd></div>
      <div><dt>{t('Voraussichtlich zu zahlen', 'Estimated amount due')}</dt><dd>{formatCents(result.dueCents, language)}</dd></div>
      {result.remainingGiftCents !== null && <div><dt>{t('Voraussichtliches Restguthaben', 'Estimated remaining balance')}</dt>
        <dd>{formatCents(result.remainingGiftCents, language)}</dd></div>}
    </dl>}
  </form>;
}

function BookingReview({ booking }: { booking: Booking }) {
  const { t } = useLanguage();
  const [rating, setRating] = useState('');
  const [comment, setComment] = useState('');
  const client = useQueryClient();
  const review = useMutation({
    mutationFn: () => sendBookingData<{ rating: number }>('/api/me/bookings/' + booking.id + '/review',
      { rating: Number(rating), comment }),
    onSuccess: () => client.invalidateQueries({ queryKey: myBookingsKey }),
  });
  const saved = booking.reviewRating ?? review.data?.rating;
  if (saved) return <p className="text-sm">Deine Bewertung · {saved}/5</p>;
  return <details className="space-y-2">
    <summary className="cursor-pointer text-sm underline">Termin bewerten</summary>
    <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); review.mutate(); }}>
      <label className="block text-sm">Bewertung
        <select className={inputCls} required value={rating} onChange={(event) => setRating(event.target.value)}>
          <option value="">{t("Bitte auswählen", "Please select")}</option>
          {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value}/5</option>)}
        </select>
      </label>
      <label className="block text-sm">Öffentlicher Kommentar (optional)
        <textarea className={inputCls} maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} />
      </label>
      <PrimaryButton type="submit" testId={'publish-review-' + booking.id} pending={review.isPending}>Bewertung veröffentlichen</PrimaryButton>
      <FormStatus error={review.error ? errorText(review.error) : null} />
    </form>
  </details>;
}

export function AccountBookings() {
  const { t } = useLanguage();
  const [status, setStatus] = useState('active');
  const filter = useRef<HTMLSelectElement>(null);
  const [announcement, setAnnouncement] = useState('');
  const list = useQuery({ queryKey: [...myBookingsKey, status], refetchInterval: 15000, refetchOnWindowFocus: 'always', queryFn: ({ signal }) => getBookingData<Booking[]>('/api/me/bookings?status=' + status, signal) });
  const now = Date.now();
  const upcoming = list.data?.filter((booking) => booking.status === 'confirmed' && Date.parse(booking.startsAt) >= now) ?? [];
  const history = list.data?.filter((booking) => booking.status !== 'confirmed' || Date.parse(booking.startsAt) < now) ?? [];
  const sections = [
    { title: t('Nächster Termin', 'Next appointment'), bookings: upcoming.slice(0, 1) },
    { title: t('Weitere anstehende Termine', 'More upcoming appointments'), bookings: upcoming.slice(1) },
    { title: t('Verlauf', 'Appointment history'), bookings: history },
  ];
  return <div className="space-y-6"><Panel title={t("Meine Termine", "My appointments")}>
    <label className="mb-4 grid gap-1">Terminstatus
      <select ref={filter} className={inputCls} value={status} onChange={(event) => {
        setStatus(event.target.value);
        setAnnouncement('');
      }}>
        <option value="active">{t("Alle außer storniert", "All except cancelled")}</option>
        <option value="confirmed">{t("Bestätigt", "Confirmed")}</option>
        <option value="cancelled">{t("Storniert", "Cancelled")}</option>
        <option value="all">{t("Alle Termine", "All appointments")}</option>
      </select>
    </label>
    <p role="status">{announcement}</p>
    {list.isPending ? <p role="status">{t("Termine werden geladen …", "Loading appointments…")}</p>
      : list.isError ? <button type="button" className="underline" onClick={() => list.refetch()}>{t("Termine erneut laden", "Reload appointments")}</button>
      : list.data.length ? <>
      {sections.filter(({ bookings }) => bookings.length > 0).map(({ title, bookings }) => <section key={title} className="mb-5">
        <h3 className="mb-2 font-semibold">{title}</h3>
        <ul className="grid gap-3">{bookings.map((booking) => <BookingRow key={booking.id} booking={booking} onCancelled={() => {
          setAnnouncement(t("Termin storniert.", "Appointment cancelled."));
          filter.current?.focus();
        }} />)}</ul>
      </section>)}</>
      : <p>{t("Keine Termine für diesen Filter.", "No appointments match this filter.")}</p>}
  </Panel><CustomerWaitlist /></div>;
}

function PaymentHistoryPanel({ booking }: { booking: Booking }) {
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: ['my-booking-payment-history', booking.id], enabled: open,
    queryFn: ({ signal }) => getBookingData<MyAppointmentPaymentHistory & { voucherCreditCents?: number; payment?: PaymentSummary }>('/api/me/bookings/' + booking.id + '/payment-history', signal),
  });
  return <details className="text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer underline">{t("Zahlungsverlauf", "Payment history")}</summary>
    {open && history.isPending && <p role="status">Zahlungen werden geladen.</p>}
    {history.isError && <button type="button" className="underline" onClick={() => history.refetch()}>Zahlungen erneut laden</button>}
    {history.data?.payment && <BookingPaymentStatus payment={history.data.payment} />}
    {booking.bundleCheckout?.voucher && <p>
      Gutschein beim Checkout · {formatCents(booking.bundleCheckout.voucher.appliedCents, language)}
    </p>}
    {!!history.data?.voucherCreditCents && <p>
      Gutschrift auf den Wertgutschein · {formatCents(history.data.voucherCreditCents, language)}
    </p>}
    {!!history.data?.packageCoveredCents && <p>Mit einem Paket bezahlt · {formatCents(history.data.packageCoveredCents, language)}</p>}
    {history.data?.payments.length === 0 && !history.data.packageCoveredCents && !history.data.payment && <p>Keine Zahlungen erfasst.</p>}
    {!!history.data?.payments.length && <ul className="space-y-1">{history.data.payments.map((payment) => <li key={payment.id}>
      <p>{t('Zahlung', 'Payment')} · {formatCents(payment.amountCents, language)} ·
        {payment.method === 'cash' ? ' Bar' : payment.method === 'external_card' ? ' Kartenzahlung' : ' Simulierte Kartenzahlung'} · {appointmentLabel(payment.createdAt, booking.timezone, language)}</p>
      {payment.discountCents > 0 && <p>Rabatt {formatCents(payment.discountCents, language)}</p>}
      {history.data?.refunds.filter(({ paymentId }) => paymentId === payment.id).map((refund) => <p key={refund.id}>
        Erstattung {formatCents(refund.amountCents, language)} · {appointmentLabel(refund.createdAt, booking.timezone, language)}
      </p>)}
    </li>)}</ul>}
  </details>;
}

const englishStatus = { confirmed: 'Confirmed', cancelled: 'Cancelled', completed: 'Completed', no_show: 'No-show' };

function BookingRow({ booking, onCancelled }: { booking: Booking; onCancelled: () => void }) {
  const { language, t } = useLanguage();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const editorId = useId();
  const editButton = useRef<HTMLButtonElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const statusLine = useRef<HTMLParagraphElement>(null);
  const [announcement, setAnnouncement] = useState('');
  useEffect(() => {
    if (editing) dateInput.current?.focus();
  }, [editing]);
  const [date, setDate] = useState(dateInZone(booking.timezone));
  const [selected, setSelected] = useState('');
  const path = `/api/me/bookings/${booking.id}`;
  const calendar = useMutation({ mutationFn: async () => {
    const blob = await customFetch<Blob>(`${path}/calendar.ics`, { responseType: 'blob' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bookity-${booking.id}.ics`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  const cancel = useMutation({ mutationFn: () => sendBookingData(`${path}/cancel`),
    onSuccess: async () => {
      onCancelled();
      await Promise.all([
        qc.invalidateQueries({ queryKey: myBookingsKey }),
        qc.invalidateQueries({ queryKey: ['my-booking-payment-history', booking.id] }),
      ]);
    } });
  const search = useMutation({ mutationFn: (requestedDate: string) => sendBookingData<Availability>(`${path}/availability`, { date: requestedDate }) });
  const move = useMutation({ mutationFn: (slot: Slot) => sendBookingData(`${path}/reschedule`, {
    startsAt: slot.startsAt, employeeId: slot.employeeId,
  }), onSuccess: async () => {
    await qc.invalidateQueries({ queryKey: myBookingsKey });
    setEditing(false);
    setSelected('');
    search.reset();
    setAnnouncement(t("Termin umgebucht.", "Appointment rescheduled."));
    editButton.current?.focus();
  } });
  const chooseDate = (next: string) => {
    setDate(next);
    setSelected('');
    search.reset();
    if (next && next >= dateInZone(booking.timezone)) search.mutate(next);
  };
  const slot = search.data?.slots.find((entry) => slotKey(entry) === selected);
  const startsAt = Date.parse(booking.startsAt);
  const notice = booking.effectiveRescheduleNoticeHours ?? booking.rescheduleNoticeHours ?? 0;
  const deadline = startsAt - notice * 3600000;
  const [, setDeadlineReached] = useState<number>();
  const future = booking.status === 'confirmed' && startsAt > Date.now();
  const canMove = future && deadline >= Date.now();
  useEffect(() => {
    if (!canMove) return;
    let timer: number;
    const update = () => {
      const remaining = deadline - Date.now();
      if (remaining < 0) {
        setEditing(false);
        setDeadlineReached(deadline);
      } else {
        timer = window.setTimeout(update, Math.min(remaining + 1, 2147483647));
      }
    };
    update();
    return () => window.clearTimeout(timer);
  }, [canMove, deadline]);
  return <li className="market-appointment space-y-2">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div><p className="font-display text-xl">{appointmentLabel(booking.startsAt, booking.timezone, language)}</p>
        <p ref={statusLine} tabIndex={-1} className="text-sm font-medium">{booking.salon}</p></div>
      <span className="market-status" data-status={booking.status}>{language === 'en' ? englishStatus[booking.status] : statusLabel[booking.status]}</span>
    </div>
    {booking.status === 'completed' && <BookingReview booking={booking} />}
    <p className="text-sm font-semibold">{formatCents(booking.priceCents, language)}</p>
    {booking.appointmentNote && <p className="whitespace-pre-wrap break-words text-sm">{booking.appointmentNote}</p>}
    <p className="text-sm">{booking.items.map((item) => [item.name, item.variantName, item.professionalName].filter(Boolean).join(' · ')).join(', ')}</p>
    <PaymentHistoryPanel booking={booking} />
    {(booking.status === 'confirmed' || booking.status === 'cancelled') && <button type="button" className="text-sm underline"
      disabled={calendar.isPending} onClick={() => calendar.mutate()}>
      {booking.status === 'cancelled' ? t("Kalenderstornierung herunterladen", "Download calendar cancellation") : t("Zum Kalender hinzufügen", "Add to calendar")}
    </button>}
    {calendar.error && <FormStatus error={errorText(calendar.error)} />}
    {future && <div className="flex gap-4 text-sm">
      <button type="button" className="market-cancel" disabled={cancel.isPending || move.isPending}
        onClick={() => { if (window.confirm(t("Termin wirklich stornieren?", "Cancel this appointment?"))) cancel.mutate(); }}>{t("Stornieren", "Cancel")}</button>
      {canMove && <button ref={editButton} type="button" className="market-reschedule" aria-expanded={editing} aria-controls={editorId}
        aria-disabled={cancel.isPending || move.isPending || undefined}
        onClick={() => { if (!cancel.isPending && !move.isPending) setEditing(!editing); }}>{t("Umbuchen", "Reschedule")}</button>}
    </div>}
    {canMove && <div id={editorId} hidden={!editing} className="space-y-3" onKeyDown={(event) => {
      if (event.key !== 'Escape' || move.isPending || !event.currentTarget.contains(event.target as Node)) return;
      event.preventDefault();
      setEditing(false);
      editButton.current?.focus();
    }}>
      <p className="text-sm">{t("Wähle einen neuen Termin. Deine Buchung und der Preis bleiben bestehen.", "Choose a new time. Your booking and price stay the same.")}</p>
      {editing && <AvailableDays endpoint={`${path}/available-dates`} date={date || dateInZone(booking.timezone)}
        busy={search.isPending || move.isPending} chooseDate={chooseDate} />}
      <label className="grid gap-1">Terminkalender
        <input ref={dateInput} type="date" className={inputCls} value={date} min={dateInZone(booking.timezone)} disabled={search.isPending}
          onChange={(e) => chooseDate(e.target.value)} />
      </label>
      <button type="button" className="underline" disabled={!date} aria-disabled={search.isPending || undefined}
        onClick={() => { if (!search.isPending) search.mutate(date); }}>{t("Termine suchen", "Find appointments")}</button>
      {search.data?.slots.length ? <SlotPicker slots={search.data.slots} zone={booking.timezone} selected={selected} onChange={setSelected} />
        : null}
      <PrimaryButton type="button" testId="reschedule-confirm" pending={move.isPending} disabled={!slot}
        onClick={() => { if (slot) move.mutate(slot); }}>{t("Umbuchung bestätigen", "Confirm reschedule")}</PrimaryButton>
    </div>}
    <p role="status" className={editing && search.data && !search.data.slots.length ? 'text-sm' : 'sr-only'}>
      {editing && search.isPending ? t("Termine werden gesucht …", "Looking for appointments…")
        : editing && search.data ? search.data.slots.length ? t("Freie Termine gefunden.", "Available appointments found.") : t("Keine freien Termine.", "No available appointments.")
          : announcement}
    </p>
    <BookingHistory booking={booking} path={path} />
    <FormStatus error={cancel.error || move.error || search.error ? errorText(cancel.error ?? move.error ?? search.error) : null} />
  </li>;
}

function BookingHistory({ booking, path }: { booking: Booking; path: string }) {
  const { language, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const history = useQuery({
    queryKey: [...myBookingsKey, booking.id, 'events', booking.status, booking.startsAt],
    queryFn: ({ signal }) => getBookingData<{ kind: keyof typeof statusLabel | 'rescheduled' | 'no_show_charge_simulated'; createdAt: string; estimatedFeeCents: number | null }[]>(`${path}/events`, signal),
    enabled: open,
  });
  return <div className="text-sm">
    <button type="button" className="underline" aria-expanded={open} onClick={() => setOpen(!open)}>{t("Verlauf", "History")}</button>
    {open && (history.isPending ? <p role="status">{t("Verlauf wird geladen …", "Loading history…")}</p>
      : history.isError ? <button type="button" className="ml-3 underline" onClick={() => history.refetch()}>{t("Verlauf erneut laden", "Reload history")}</button>
      : <ul className="mt-2 space-y-1">{history.data.map((event, index) => <li key={`${event.kind}/${event.createdAt}/${index}`}>
        {appointmentLabel(event.createdAt, booking.timezone, language)} · {event.kind === 'rescheduled' ? t("Umgebucht", "Rescheduled")
          : event.kind === 'no_show_charge_simulated' ? t('Test: Ausfallgebühr simuliert', 'Test: no-show fee simulated')
          : (language === 'en' ? englishStatus : statusLabel)[event.kind]}
        {!!event.estimatedFeeCents && (event.kind === 'no_show_charge_simulated'
          ? ' · ' + formatCents(event.estimatedFeeCents, language)
          : ' · ' + t('Mögliche Gebühr', 'Possible fee') + ' ' + formatCents(event.estimatedFeeCents, language))}
      </li>)}</ul>)}
  </div>;
}

function CustomerWaitlist() {
  const path = '/api/me/booking-waitlist';
  const qc = useQueryClient();
  const list = useQuery({ queryKey: [path], refetchInterval: 15000, refetchOnWindowFocus: 'always', queryFn: ({ signal }) =>
    getBookingData<{ locationId: string; salon: string; slug: string; date: string; openedAt: string | null }[]>(path, signal) });
  const remove = useMutation({ mutationFn: ({ locationId, date }: { locationId: string; date: string }) =>
    sendBookingData(`${path}/${locationId}/${date}`, undefined, 'DELETE'),
  onSuccess: () => qc.invalidateQueries({ queryKey: [path] }) });
  if (list.isError) return <button type="button" className="underline" onClick={() => list.refetch()}>Warteliste erneut laden</button>;
  if (!list.data?.length) return null;
  return <Panel title="Meine Warteliste">
    <ul className="space-y-3">{list.data.map((entry) => <li key={`${entry.locationId}/${entry.date}`}>
      <Link href={`/salons/${entry.slug}`} className="underline">{entry.salon}</Link> · {entry.date}
      {entry.openedAt && <p role="status">Die Terminplanung hat sich geändert. Prüfe die aktuelle Verfügbarkeit.</p>}
      <button type="button" disabled={remove.isPending} className="ml-3 text-sm underline" onClick={() => remove.mutate(entry)}>Entfernen</button>
    </li>)}</ul>
    <FormStatus error={remove.error ? errorText(remove.error) : null} />
  </Panel>;
}
