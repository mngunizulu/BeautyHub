import { BookingPaymentStatus, type PaymentSummary } from '@/components/booking-payment-status';
import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch, type AppointmentPaymentBalance, type AppointmentPaymentInputMethod, type AppointmentRefund } from '@workspace/api-client-react';
import { useVoucher, VoucherInput } from '@/components/pos-vouchers';
import { Field, FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData, type Booking } from '@/lib/booking';
import { formatCents } from '@/lib/format';

const centsFromInput = (value: string) => /^\d{1,8}([.,]\d{1,2})?$/.test(value)
  ? Math.round(Number(value.replace(',', '.')) * 100) : 0;
const methods = { cash: 'Bar', external_card: 'Kartenzahlung', simulated_card: 'Simulierte Kartenzahlung' };

export function AppointmentPayments({ booking, calendarPath, organizationId, delegate = false }: { booking: Booking; calendarPath: string; organizationId: string; delegate?: boolean }) {
  const qc = useQueryClient();
  const voucher = useVoucher(organizationId);
  const refreshDaily = () => Promise.all([qc.invalidateQueries({ queryKey: ["appointment-transactions"] }), qc.invalidateQueries({ queryKey: [calendarPath] })]);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [discount, setDiscount] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [method, setMethod] = useState<AppointmentPaymentInputMethod>('cash');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const fieldId = useId();
  const path = calendarPath + '/' + booking.id + '/payments';
  const balance = useQuery({ queryKey: [path], enabled: open, queryFn: ({ signal }) => getBookingData<AppointmentPaymentBalance & { payment?: PaymentSummary }>(path, signal) });
  const deposit = booking.status === 'confirmed';
  const outstanding = balance.data?.outstandingCents ?? 0;
  const canDiscount = !delegate && !deposit && !booking.bundleCheckout?.voucher;
  const discountCents = canDiscount ? centsFromInput(discount) : 0;
  const validDiscount = !canDiscount || !discount.trim() || (discountCents > 0 && !!discountReason.trim());
  const cents = deposit ? centsFromInput(amount) : outstanding - (canDiscount ? voucher.quote?.discountCents ?? discountCents : 0);
  const record = useMutation({
    mutationFn: () => sendBookingData(path, { idempotencyKey: key, amountCents: cents, method, kind: deposit ? 'deposit' : 'settlement',
      discountCents: discountCents || undefined, discountReason: discountCents ? discountReason.trim() : undefined, voucherCode: canDiscount ? voucher.quote?.code : undefined }),
    onSuccess: async () => { await Promise.all([balance.refetch(), refreshDaily(), qc.invalidateQueries({ queryKey: ['/api/organizations/' + organizationId + '/pos-vouchers'] })]); voucher.update(''); setKey(crypto.randomUUID()); setAmount(''); setDiscount(''); setDiscountReason(''); },
  });
  const applyPackage = useMutation({
    mutationFn: () => sendBookingData(path + '/package'),
    onSuccess: () => Promise.all([balance.refetch(), refreshDaily()]),
  });
  return <details className="min-w-0 rounded-lg border border-border px-3 text-sm" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">Zahlungen</summary>
    {open && <div className="min-w-0 space-y-3 pb-3">
      {balance.isPending && <p role="status">Zahlungen werden geladen \u2026</p>}
      {balance.isError && <button type="button" className="underline" onClick={() => balance.refetch()}>Zahlungen erneut laden</button>}
      {balance.data && <>
        {balance.data.payment && <BookingPaymentStatus payment={balance.data.payment} />}
        <dl className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-2">
          <div><dt>Erfasst</dt><dd className="font-semibold">{formatCents(balance.data.paidCents)}</dd></div>
          {(deposit || booking.status === 'completed') && <div><dt>Offen</dt><dd className="font-semibold">{formatCents(outstanding)}</dd></div>}
        </dl>
        <p className="empty:hidden">
          {!!balance.data.packageCoveredCents && ' · Paket ' + formatCents(balance.data.packageCoveredCents)}
          {balance.data.discountCents > 0 && ' \u00b7 Rabatt ' + formatCents(balance.data.discountCents)}
          {balance.data.refundedCents > 0 && ' \u00b7 Erstattet ' + formatCents(balance.data.refundedCents)}
        </p>
        {!!balance.data.entries.length && <ul className="space-y-1">
          {balance.data.entries.map((entry) => <PaymentEntry key={entry.id} entry={entry}
            refunds={balance.data.refunds.filter((refund) => refund.paymentId === entry.id)}
            path={path + '/' + entry.id} canRefund={!delegate && !deposit} canDownload={!delegate} refresh={() => Promise.all([balance.refetch(), refreshDaily()])} />)}
        </ul>}
        {outstanding > 0 && (deposit || booking.status === 'completed') && <fieldset className="min-w-0 space-y-3 [&>button]:min-h-11 max-sm:[&>button]:w-full" disabled={record.isPending || applyPackage.isPending}>
          {deposit && <Field id={fieldId + '-amount'} label="Zahlungsbetrag (EUR)">
            <input id={fieldId + '-amount'} inputMode="decimal" className={inputCls} value={amount}
              onChange={(event) => { setAmount(event.target.value); setKey(crypto.randomUUID()); }} />
          </Field>}
          {canDiscount && <>
            {!discount.trim() && <VoucherInput voucher={voucher} onChange={() => setKey(crypto.randomUUID())} />}
            <Field id={fieldId + '-discount'} label="Rabatt (EUR, optional)">
              <input id={fieldId + '-discount'} className={inputCls} inputMode="decimal" value={discount} disabled={!!voucher.code.trim()}
                onChange={(event) => { setDiscount(event.target.value); setKey(crypto.randomUUID()); }} />
            </Field>
            {discountCents > 0 && <Field id={fieldId + '-discount-reason'} label="Rabattgrund">
              <input id={fieldId + '-discount-reason'} className={inputCls} maxLength={240} value={discountReason}
                onChange={(event) => { setDiscountReason(event.target.value); setKey(crypto.randomUUID()); }} />
            </Field>}
            <p>Zahlbetrag {formatCents(Math.max(0, cents))}</p>
          </>}
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={method === 'external_card'} onChange={(event) => {
              setMethod(event.target.checked ? 'external_card' : 'cash');
              setKey(crypto.randomUUID());
            }} />
            Kartenzahlung
          </label>
          <p className="text-muted-foreground">Erfasst eine bereits vor Ort erhaltene Zahlung. Ohne Häkchen wird Barzahlung erfasst.</p>
          {!delegate && booking.source === 'online' && !deposit && booking.items.length === 1 && !booking.items[0]?.variantId && !balance.data.entries.length &&
            <PrimaryButton type="button" testId="apply-appointment-package" variant="ghost" pending={applyPackage.isPending}
              onClick={() => applyPackage.mutate()}>Kundenpaket anwenden</PrimaryButton>}
          <PrimaryButton type="button" testId="record-appointment-payment" pending={record.isPending} disabled={!validDiscount || (canDiscount && !!voucher.code.trim() && !voucher.quote) || cents <= 0 || cents > outstanding}
            onClick={() => record.mutate()}>Zahlung erfassen</PrimaryButton>
        </fieldset>}
      </>}
      <FormStatus error={record.error || applyPackage.error ? errorText(record.error ?? applyPackage.error) : null} />
    </div>}
  </details>;
}

function PaymentEntry({ entry, refunds, path, canRefund, canDownload, refresh }: {
  entry: AppointmentPaymentBalance['entries'][number]; refunds: AppointmentRefund[]; path: string; canRefund: boolean; canDownload: boolean; refresh: () => Promise<unknown>;
}) {
  const fieldId = useId();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID());
  const amountCents = centsFromInput(amount);
  const available = entry.amountCents - refunds.reduce((sum, row) => sum + row.amountCents, 0);
  const refund = useMutation({
    mutationFn: () => sendBookingData(path + '/refunds', { idempotencyKey: key, amountCents, reason }),
    onSuccess: async () => { await refresh(); setKey(crypto.randomUUID()); setAmount(''); setReason(''); },
  });
  const receipt = useMutation({ mutationFn: async () => {
    const file = await customFetch<Blob>(path + '/receipt', { responseType: 'blob' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bookity-zahlung-' + entry.id + '.txt';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } });
  return <li className="min-w-0 space-y-2 rounded-md border [overflow-wrap:anywhere] border-border p-2">
    <p>{entry.kind === 'deposit' ? 'Anzahlung' : 'Restzahlung'} \u00b7 {methods[entry.method]} \u00b7 {formatCents(entry.amountCents)}</p>
    {entry.discountCents > 0 && <p>Rabatt {formatCents(entry.discountCents)} \u00b7 {entry.discountReason}</p>}
    {canDownload && <button type="button" className="min-h-11 text-left underline" disabled={receipt.isPending} onClick={() => receipt.mutate()}>Zahlungsnachweis herunterladen</button>}
    {refunds.length > 0 && <ul>{refunds.map((row) => <li key={row.id}>Erstattung {formatCents(row.amountCents)} \u00b7 {row.reason}</li>)}</ul>}
    {canRefund && available > 0 && <details>
      <summary className="min-h-11 cursor-pointer py-3 underline">Erstattung erfassen</summary>
      <fieldset className="mt-2 min-w-0 space-y-2 [&>button]:min-h-11 max-sm:[&>button]:w-full" disabled={refund.isPending}>
        <Field id={fieldId + '-amount'} label="Erstattung (EUR)">
          <input id={fieldId + '-amount'} className={inputCls} inputMode="decimal" value={amount}
            onChange={(event) => { setAmount(event.target.value); setKey(crypto.randomUUID()); }} />
        </Field>
        <Field id={fieldId + '-reason'} label="Grund">
          <input id={fieldId + '-reason'} className={inputCls} maxLength={240} value={reason}
            onChange={(event) => { setReason(event.target.value); setKey(crypto.randomUUID()); }} />
        </Field>
        <PrimaryButton type="button" testId="record-appointment-refund" pending={refund.isPending}
          disabled={amountCents <= 0 || amountCents > available || !reason.trim()} onClick={() => refund.mutate()}>Erstattung speichern</PrimaryButton>
      </fieldset>
    </details>}
    <FormStatus error={receipt.error || refund.error ? errorText(receipt.error ?? refund.error) : null} />
  </li>;
}
