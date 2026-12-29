import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { FormStatus } from '@/components/forms';
import { errorText } from '@/lib/api';
import { appointmentLabel, sendBookingData, type Booking } from '@/lib/booking';
import { formatCents } from '@/lib/format';

type Action = 'cancelled' | 'completed' | 'no_show' | 'correct';
const title = { cancelled: 'Termin stornieren', completed: 'Termin hat stattgefunden', no_show: 'Kunde nicht erschienen', correct: 'Nichterscheinen korrigieren' };

export function BookingStatusActions({ booking, path, owner = false }: { booking: Booking; path: string; owner?: boolean }) {
  const [action, setAction] = useState<Action>();
  const qc = useQueryClient();
  const change = useMutation({
    mutationFn: (next: Action) => sendBookingData(path + '/' + booking.id + '/status',
      next === 'correct' ? { status: 'completed', correctNoShow: true } : { status: next }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: [path] });
      setAction(undefined);
    },
  });
  const choose = (next: Action) => { change.reset(); setAction(next); };
  const ended = Date.parse(booking.endsAt) <= Date.now();
  const started = Date.parse(booking.startsAt) <= Date.now();
  return <>
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm [&>button]:min-h-11">
      {booking.status === 'confirmed' && <>
        {ended && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => choose('completed')}>
          <Check size={16} aria-hidden />{title.completed}
        </button>}
        <button type="button" className="market-cancel inline-flex items-center gap-1" onClick={() => choose('cancelled')}>
          <X size={16} aria-hidden />{title.cancelled}
        </button>
        {started && <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => choose('no_show')}>
          <X size={16} aria-hidden />{title.no_show}
        </button>}
      </>}
      {booking.status === 'no_show' && owner && ended && <button type="button" className="underline" onClick={() => choose('correct')}>{title.correct}</button>}
    </div>
    <AlertDialog open={!!action} onOpenChange={(open) => { if (!open && !change.isPending) setAction(undefined); }}>
      <AlertDialogContent className="overflow-y-auto rounded-xl [overflow-wrap:anywhere]"
        style={{ width: 'min(calc(100vw - 2rem), 32rem)', maxHeight: 'calc(100dvh - 2rem)' }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{action ? title[action] : 'Terminstatus ändern'}</AlertDialogTitle>
          <AlertDialogDescription>
            {appointmentLabel(booking.startsAt, booking.timezone)} · {booking.salon}{booking.customerName ? ' · ' + booking.customerName : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {action === 'no_show' && <p>{booking.noShowFeeCents != null ? 'Geschätzte Gebühr laut Buchungsbedingungen: ' + formatCents(booking.noShowFeeCents) + '. ' : ''}
          Die Statusänderung löst keine Abbuchung aus.</p>}
        {action === 'cancelled' && <p>Der Termin wird freigegeben. Bei einem eingesetzten Wertgutschein wird der verwendete Betrag zurückgebucht.</p>}
        {action === 'completed' && <p>Der Termin wird als abgeschlossen erfasst. Der Zahlungsstatus wird separat geführt.</p>}
        {action === 'correct' && <p>Der Termin wird als abgeschlossen erfasst. Bereits verbuchte Zahlungen oder Gutscheine müssen separat geprüft werden.</p>}
        <FormStatus error={change.error ? errorText(change.error) : null} />
        <AlertDialogFooter className="gap-2 [&>button]:min-h-11">
          <AlertDialogCancel disabled={change.isPending}>Abbrechen</AlertDialogCancel>
          <AlertDialogAction disabled={change.isPending} onClick={(event) => {
            event.preventDefault();
            if (action) change.mutate(action);
          }}>Bestätigen</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
