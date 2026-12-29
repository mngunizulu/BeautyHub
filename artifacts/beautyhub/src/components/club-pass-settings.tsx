import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';

export type ClubPassOffer = { cents: number; days: number; sellerName: string; sellerAddress: string; sellerEmail: string; benefits: string };

export function ClubPassSettings({ organizationId, club, clubKey }: {
  organizationId: string; club: { id: string; passOffer: ClubPassOffer | null }; clubKey: string;
}) {
  const path = '/api/organizations/' + organizationId + '/club-passes';
  const client = useQueryClient();
  const status = useQuery({ queryKey: [path], queryFn: ({ signal }) =>
    getBookingData<{ enabled: boolean; connected: boolean; ready: boolean }>(path, signal), retry: false });
  const [paid, setPaid] = useState(!!club.passOffer);
  const connect = useMutation({ mutationFn: () => sendBookingData<{ url: string }>(path + '/connect'),
    onSuccess: ({ url }) => location.assign(url) });
  const save = useMutation({
    mutationFn: (offer: ClubPassOffer | null) => sendBookingData(path + '/' + club.id + '/offer', { offer }, 'PUT'),
    onSuccess: () => client.invalidateQueries({ queryKey: [clubKey] }),
  });
  const old = club.passOffer;
  return <section className="space-y-3 border-t pt-4" aria-label="Club-Pass">
    <h3 className="font-semibold">Kostenlose Einladung oder Club-Pass</h3>
    <p className="text-sm">Der bezahlte Pass gilt für neue Einladungen und endet automatisch. Ohne bezahlten Pass lädst du deine Kunden kostenlos ein.</p>
    {status.data?.enabled && !status.data.ready && <div>
      <p className="text-sm">{status.data.connected ? 'Die Stripe-Testfreischaltung ist noch offen.' : 'Verbinde zuerst das Stripe-Testkonto des Betriebs.'}</p>
      <PrimaryButton type="button" testId="connect-club-stripe" pending={connect.isPending}
        onClick={() => connect.mutate()}>Stripe Connect einrichten</PrimaryButton>
      <button type="button" className="ml-3 underline" onClick={() => status.refetch()}>Stripe-Status prüfen</button>
    </div>}
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const f = new FormData(event.currentTarget);
      save.mutate(paid ? { cents: Math.round(Number(f.get('price')) * 100), days: Number(f.get('days')),
        sellerName: String(f.get('sellerName')), sellerAddress: String(f.get('sellerAddress')),
        sellerEmail: String(f.get('sellerEmail')), benefits: String(f.get('benefits')) } : null);
    }}>
      <label className="flex items-center gap-2"><input type="checkbox" checked={paid} disabled={!paid && !status.data?.ready}
        onChange={(event) => { setPaid(event.target.checked); save.reset(); }} />Bezahlten Club-Pass für neue Einladungen anbieten</label>
      {paid && <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Gesamtpreis in Euro<input name="price" type="number" step="0.01" min="0.50" max="100000" required className={inputCls} defaultValue={old ? old.cents / 100 : ''} /></label>
        <label className="grid gap-1 text-sm">Laufzeit des Passes in Tagen<input name="days" type="number" min={1} max={3650} required className={inputCls} defaultValue={old?.days ?? ''} /></label>
        <label className="grid gap-1 text-sm">Rechtlicher Name des Betriebs<input name="sellerName" required minLength={2} maxLength={160} className={inputCls} defaultValue={old?.sellerName} /></label>
        <label className="grid gap-1 text-sm">Anschrift des Betriebs<input name="sellerAddress" required minLength={10} maxLength={300} className={inputCls} defaultValue={old?.sellerAddress} /></label>
        <label className="grid gap-1 text-sm">Kontakt-E-Mail des Betriebs<input name="sellerEmail" type="email" required maxLength={254} className={inputCls} defaultValue={old?.sellerEmail} /></label>
        <label className="grid gap-1 text-sm">Enthaltene Vorteile<textarea name="benefits" required maxLength={500} className={inputCls} defaultValue={old?.benefits} /></label>
      </div>}
      <PrimaryButton testId="save-club-pass-offer" pending={save.isPending} disabled={paid && !status.data?.ready || !paid && !old}>
        Angebot speichern
      </PrimaryButton>
    </form>
    <FormStatus error={status.error || save.error || connect.error ? errorText(status.error ?? save.error ?? connect.error) : null}
      success={save.isSuccess ? 'Club-Angebot gespeichert.' : null} />
  </section>;
}
