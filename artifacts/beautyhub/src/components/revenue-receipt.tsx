import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Field, FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { sendBookingData } from '@/lib/booking';

type Source = { kind: 'gift'; voucherId: string; locations: { id: string; name: string }[] }
  | { kind: 'no_show'; bookingId: string };

export function RevenueReceipt({ organizationId, source, maxCents }: {
  organizationId: string; source: Source; maxCents: number;
}) {
  const id = useId();
  const qc = useQueryClient();
  const [amount, setAmount] = useState('');
  const [locationId, setLocationId] = useState(source.kind === 'gift' ? source.locations[0]?.id ?? '' : '');
  const [method, setMethod] = useState('cash');
  const cents = /^\d{1,8}([.,]\d{1,2})?$/.test(amount) ? Math.round(Number(amount.replace(',', '.')) * 100) : 0;
  const receipt = useMutation({
    mutationFn: () => sendBookingData('/api/organizations/' + organizationId + '/ancillary-receipts', {
      ...(source.kind === 'gift' ? { kind: 'gift', voucherId: source.voucherId, locationId }
        : { kind: 'no_show', bookingId: source.bookingId }),
      amountCents: cents, method,
    }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['business-analytics'] }),
  });
  return <details>
    <summary className="cursor-pointer underline">{source.kind === 'gift' ? 'Gutscheinverkauf erfassen' : 'No-Show-Zahlung erfassen'}</summary>
    {receipt.isSuccess ? <p role="status">Zahlungseingang erfasst.</p> : <form className="my-2 space-y-2" onSubmit={(event) => {
      event.preventDefault();
      if (cents > 0 && cents <= maxCents && (source.kind !== 'gift' || locationId)) receipt.mutate();
    }}>
      {source.kind === 'gift' && <Field id={id + '-location'} label="Verkaufsstandort">
        <select id={id + '-location'} className={inputCls} value={locationId} onChange={(event) => setLocationId(event.target.value)}>
          {source.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </Field>}
      <Field id={id + '-amount'} label="Erhaltener Betrag (EUR)">
        <input id={id + '-amount'} className={inputCls} inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
      </Field>
      <Field id={id + '-method'} label="Erhalten per">
        <select id={id + '-method'} className={inputCls} value={method} onChange={(event) => setMethod(event.target.value)}>
          <option value="cash">Bar</option><option value="external_card">Externes Kartenterminal</option><option value="bank_transfer">Überweisung</option>
        </select>
      </Field>
      <p className="text-sm">Erfasse hier einen bereits erhaltenen und bisher nicht verbuchten Betrag.</p>
      <PrimaryButton testId="record-ancillary-receipt" pending={receipt.isPending} disabled={!cents || cents > maxCents || source.kind === 'gift' && !locationId}>
        Zahlungseingang speichern
      </PrimaryButton>
      <FormStatus error={receipt.error ? errorText(receipt.error) : null} />
    </form>}
  </details>;
}
