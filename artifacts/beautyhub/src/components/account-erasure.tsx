import { useState } from 'react';
import { useClerk } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { basePath } from '@/lib/auth';
import { getBookingData, sendBookingData } from '@/lib/booking';

export function ErasureDialog({ businessId }: { businessId?: string }) {
  const { signOut } = useClerk();
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const title = businessId ? 'Betrieb stilllegen' : 'Privatkonto löschen';
  const action = useMutation({
    mutationFn: () => sendBookingData<void>(businessId ? `/api/organizations/${businessId}/closure` : '/api/me/self-erasure',
      { confirmed: true, reason }),
    onSuccess: async () => {
      if (!businessId) {
        cache.clear();
        try { await signOut({ redirectUrl: basePath + '/' }); }
        finally { window.location.assign(basePath + '/'); }
        return;
      }
      setOpen(false);
      await cache.invalidateQueries();
    },
  });
  return <AlertDialog open={open} onOpenChange={setOpen}>
    <AlertDialogTrigger asChild><button type="button" className="text-sm text-destructive underline">{title}</button></AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}?</AlertDialogTitle>
        <AlertDialogDescription>{businessId
          ? 'Der Betrieb wird sofort stillgelegt. Neue Buchungen und der Betriebszugang werden gesperrt. Offene Termine wickelt das Bookity-Team einzeln ab, bevor es die Löschung abschließt.'
          : 'Dein Kontozugriff endet sofort. Bestehende Termine bleiben vereinbart. Bitte kläre offene Termine vorab mit dem Betrieb.'}</AlertDialogDescription>
      </AlertDialogHeader>
      <label className="grid gap-2 text-sm">Grund (optional)
        <textarea className={inputCls} value={reason} maxLength={500}
          onChange={(event) => setReason(event.target.value)} placeholder="Bitte gib keine personenbezogenen Daten ein." />
      </label>
      <FormStatus error={action.error ? errorText(action.error) : null} />
      <AlertDialogFooter>
        <AlertDialogCancel disabled={action.isPending}>Abbrechen</AlertDialogCancel>
        <PrimaryButton type="button" pending={action.isPending} testId="button-confirm-erasure" onClick={() => action.mutate()}>{title} bestätigen</PrimaryButton>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

export function BusinessClosureStatus({ organizationId }: { organizationId: string }) {
  const query = useQuery({
    queryKey: ['business-closure', organizationId],
    queryFn: () => getBookingData<{ requestedAt: string } | null>(`/api/organizations/${organizationId}/closure`),
    retry: false,
  });
  return <div className="mx-auto max-w-3xl px-5 pt-10">
    <Panel title="Betrieb stillgelegt">
      <p>{query.data ? 'Dein Antrag ist eingegangen. Das Bookity-Team wickelt offene Termine einzeln ab und prüft den Abschluss.' :
        'Für diesen Betrieb ist der reguläre Zugang gesperrt.'}</p>
    </Panel>
  </div>;
}

const cases = '/api/ops/business-closures';
const feedback = '/api/ops/erasure-feedback';
type Closure = { id: string; name: string; reason: string; requestedAt: string; finalizedAt: string | null; finalizedBy: string | null };
type Appointment = { id: string; startsAt: string; endsAt: string; location: string; priceCents: number };
type Resolved = { bookingId: string; action: string; actorId: string; createdAt: string };
const date = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' });
const euros = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });

export function OperationsErasure() {
  const cache = useQueryClient();
  const [id, setId] = useState('');
  const [after, setAfter] = useState('');
  const [finalized, setFinalized] = useState(false);
  const [settled, setSettled] = useState(false);
  const list = useQuery({ queryKey: [cases, finalized, after], queryFn: () =>
    getBookingData<{ rows: Closure[]; next: string | null }>(`${cases}?finalized=${finalized}${after ? '&after=' + after : ''}`) });
  const selected = list.data?.rows.find((item) => item.id === id);
  const appointments = useQuery({
    queryKey: [cases, id, 'appointments'], enabled: Boolean(id),
    queryFn: () => getBookingData<{ rows: Appointment[]; history: Resolved[] }>(`${cases}/${id}/appointments`),
  });
  const resolve = useMutation({
    mutationFn: ({ booking, action }: { booking: string; action: 'cancelled' | 'completed' }) =>
      sendBookingData<void>(`${cases}/${id}/appointments/${booking}`, { action }),
    onSuccess: () => appointments.refetch(),
  });
  const finalize = useMutation({
    mutationFn: () => sendBookingData<void>(`${cases}/${id}/finalize`, { obligationsSettled: settled }),
    onSuccess: async () => { setId(''); setSettled(false); await cache.invalidateQueries({ queryKey: [cases] }); },
  });
  const download = useMutation({
    mutationFn: () => customFetch<Blob>(feedback, { responseType: 'blob' }),
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bookity-loeschfeedback.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const clear = useMutation({ mutationFn: () => sendBookingData<void>(feedback + '/clear', { confirmed: true }) });
  return <div className="space-y-6">
    <Panel title="Stillgelegte Betriebe">
      <FormStatus error={list.error ? errorText(list.error) : null} />
      <label className="mb-3 flex items-center gap-2"><input type="checkbox" checked={finalized} onChange={(event) => {
        setFinalized(event.target.checked); setAfter(''); setId('');
      }} />Abgeschlossene Fälle anzeigen</label>
      {list.data?.rows.length === 0 && <p>Keine Fälle in dieser Ansicht.</p>}
      <ul className="space-y-2">{list.data?.rows.map((item) => <li key={item.id}>
        <button type="button" className="underline" aria-pressed={id === item.id} onClick={() => {
          setId(item.id); setSettled(false); resolve.reset(); finalize.reset();
        }}>{item.name} · {date.format(new Date(item.requestedAt))}</button>
      </li>)}</ul>
      {after && <button type="button" className="mr-4 underline" onClick={() => { setAfter(''); setId(''); }}>Erste Seite</button>}
      {list.data?.next && <button type="button" className="underline" onClick={() => { setAfter(list.data!.next!); setId(''); }}>Nächste Fälle</button>}
      {selected && <div className="mt-4 space-y-4">
        <p className="break-all text-sm">Vorgang {selected.id}</p>
        {selected.reason && <p className="whitespace-pre-wrap break-words">{selected.reason}</p>}
        <h3 className="font-semibold">Offene Termine einzeln abwickeln</h3>
        <FormStatus error={appointments.error ? errorText(appointments.error) : null} />
        {appointments.data?.rows.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-3 border-b py-2">
          <span>{date.format(new Date(item.startsAt))} · {item.location} · {euros.format(item.priceCents / 100)}</span>
          <button type="button" className="underline" disabled={resolve.isPending}
            onClick={() => { if (window.confirm('Diesen Termin stornieren und den Kunden informieren?')) resolve.mutate({ booking: item.id, action: 'cancelled' }); }}>Stornieren</button>
          <button type="button" className="underline disabled:opacity-50" disabled={resolve.isPending || +new Date(item.endsAt) > Date.now()}
            onClick={() => resolve.mutate({ booking: item.id, action: 'completed' })}>Abschließen</button>
        </div>)}
        <FormStatus error={resolve.error ? errorText(resolve.error) : null} />
        {!!appointments.data?.history.length && <details><summary>Abwicklungsverlauf</summary>
          {appointments.data.history.map((item) => <p key={item.bookingId} className="break-all text-sm">
            {date.format(new Date(item.createdAt))} · {item.action === 'cancelled' ? 'Storniert' : 'Abgeschlossen'} · {item.bookingId} · {item.actorId}
          </p>)}
        </details>}
        {selected.finalizedAt && <p className="break-all text-sm">Abgeschlossen am {date.format(new Date(selected.finalizedAt))} · {selected.finalizedBy}</p>}
        {!selected.finalizedAt && appointments.data?.rows.length === 0 && <div className="space-y-3">
          <label className="flex items-start gap-2"><input type="checkbox" checked={settled} onChange={(event) => setSettled(event.target.checked)} />
            Ich habe offene Zahlungen, Erstattungen und sonstige Verpflichtungen geprüft und abgewickelt.</label>
          <PrimaryButton type="button" pending={finalize.isPending} testId="button-finalize-closure" disabled={!settled || resolve.isPending}
            onClick={() => { if (window.confirm('Stilllegung endgültig abschließen?')) finalize.mutate(); }}>Stilllegung abschließen</PrimaryButton>
          <FormStatus error={finalize.error ? errorText(finalize.error) : null} />
        </div>}
      </div>}
    </Panel>
    <Panel title="Feedback zur Privatkontolöschung">
      <p className="mb-3 text-sm">Optionale Gründe werden getrennt gespeichert und nach 90 Tagen gelöscht.</p>
      <div className="flex flex-wrap gap-3">
        <PrimaryButton type="button" pending={download.isPending} testId="button-export-erasure-feedback" onClick={() => download.mutate()}>CSV herunterladen</PrimaryButton>
        <PrimaryButton type="button" variant="ghost" pending={clear.isPending} testId="button-clear-erasure-feedback"
          onClick={() => { if (window.confirm('Alle gespeicherten Löschgründe endgültig löschen?')) clear.mutate(); }}>Feedback löschen</PrimaryButton>
      </div>
      <FormStatus error={clear.error || download.error ? errorText(clear.error ?? download.error) : null}
        success={clear.isSuccess ? 'Feedback gelöscht.' : null} />
    </Panel>
  </div>;
}
