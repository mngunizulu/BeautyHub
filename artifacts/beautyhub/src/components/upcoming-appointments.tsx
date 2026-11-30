import { Link } from 'wouter';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormStatus, Panel } from '@/components/forms';
import { appointmentLabel, getBookingData, sendBookingData, type Booking } from '@/lib/booking';
import { errorText } from '@/lib/api';
import { formatCents } from '@/lib/format';

type Upcoming = { count: number; expectedCents: number; appointments: Booking[] };

export function UpcomingAppointments({ organizationId }: { organizationId: string }) {
  const path = `/api/organizations/${organizationId}/booking-calendar`;
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [path, 'upcoming'], refetchInterval: 15000,
    queryFn: ({ signal }) => getBookingData<Upcoming>(path + '/upcoming', signal),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => sendBookingData(path + '/' + id + '/status', { status: 'cancelled' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [path] }),
  });
  return <Panel title="Anstehende und laufende Termine">
    {query.isPending ? <p role="status">Termine werden geladen …</p>
      : query.isError ? <button type="button" className="underline" onClick={() => void query.refetch()}>Termine erneut laden</button>
      : <>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-sm text-muted-foreground">Bestätigte Termine</dt><dd className="font-display text-3xl">{query.data.count}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Voraussichtlicher Umsatz</dt><dd className="font-display text-3xl">{formatCents(query.data.expectedCents)}</dd></div>
        </dl>
        <p className="mt-2 text-sm text-muted-foreground">Summe der gebuchten Leistungen vor Abzug bereits geleisteter Zahlungen.</p>
        {query.data.count === 0 ? <p className="mt-4">Keine anstehenden oder laufenden Termine.</p>
          : <ul className="mt-3 grid gap-2">
            {query.data.appointments.map((booking) => <li key={booking.id} className="market-appointment flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{appointmentLabel(booking.startsAt, booking.timezone)} · {booking.salon}</p>
                <p className="text-sm text-muted-foreground">{[booking.customerName, booking.employeeName, booking.items.map(({ name }) => name).join(', ')].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="market-status" data-status="confirmed">Bestätigt</span>
                <span className="font-medium">{formatCents(booking.priceCents)}</span>
                <button type="button" className="market-cancel text-sm" disabled={cancel.isPending} onClick={() => {
                  if (window.confirm('Termin wirklich stornieren?')) cancel.mutate(booking.id);
                }}>Stornieren</button>
              </div>
            </li>)}
          </ul>}
        {query.data.count > query.data.appointments.length && <p className="text-sm">Die nächsten {query.data.appointments.length} Termine werden angezeigt.</p>}
        <Link className="mt-3 inline-block underline" href={`/unternehmen/${organizationId}?bereich=kalender`}>Zum Kalender</Link>
      </>}
    <FormStatus error={cancel.error ? errorText(cancel.error) : null} success={cancel.isSuccess ? 'Termin storniert.' : null} />
  </Panel>;
}
