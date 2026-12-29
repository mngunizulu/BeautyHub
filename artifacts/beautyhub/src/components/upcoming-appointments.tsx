import { BookingPaymentStatus } from "@/components/booking-payment-status";
import { BookingStatusActions } from "@/components/booking-status-actions";
import { useState } from 'react';
import { Link } from 'wouter';
import { useQuery } from '@tanstack/react-query';
import { Field, Panel, inputCls } from '@/components/forms';
import { appointmentLabel, getBookingData, statusLabel, type Booking } from '@/lib/booking';
import { formatCents } from '@/lib/format';

type Upcoming = { count: number; expectedCents: number; appointments: Booking[] };

const statuses = {
  upcoming: 'Anstehend und laufend',
  confirmed: 'Bestätigt',
  business: 'Storniert durch Betrieb',
  customer: 'Storniert durch Kund:in',
  completed: 'Abgeschlossen',
  no_show: 'Nicht erschienen',
  unknown: 'Storniert ohne Herkunft',
} as const;

export function UpcomingAppointments({ organizationId }: { organizationId: string }) {
  const [status, setStatus] = useState<keyof typeof statuses>('upcoming');
  const path = `/api/organizations/${organizationId}/booking-calendar`;
  const query = useQuery({
    queryKey: [path, 'upcoming'], refetchInterval: 15000,
    queryFn: ({ signal }) => getBookingData<Upcoming>(path + '/upcoming', signal),
  });
  const today = new Date().toISOString().slice(0, 10);
  const recent = useQuery({
    queryKey: [path, 'overview', today], enabled: status !== 'upcoming', refetchInterval: 15000,
    queryFn: ({ signal }) => {
      const midnight = Date.parse(today + 'T00:00:00Z');
      const range = new URLSearchParams({
        from: new Date(midnight - 30 * 86400000).toISOString(),
        to: new Date(midnight + 30 * 86400000).toISOString(),
      });
      return getBookingData<Booking[]>(path + '?' + range, signal);
    },
  });
  const result = status === 'upcoming' ? query : recent;
  const appointments = status === 'upcoming' ? query.data?.appointments ?? [] : (recent.data ?? []).filter((booking) =>
    status === 'business' || status === 'customer' || status === 'unknown'
      ? booking.status === 'cancelled' && (booking.statusOrigin ?? 'unknown') === status
      : booking.status === status);
  return <Panel className="mobile-workflow-panel" title={status === "upcoming" ? "Anstehende und laufende Termine" : "Termine"}>
    <Field id="overview-appointment-status" label="Terminstatus">
      <select id="overview-appointment-status" className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as keyof typeof statuses)}>
        {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </Field>
    {status !== 'upcoming' && <p className="mt-2 text-sm text-muted-foreground">Zeitraum: 30 Tage zurück und 30 Tage voraus.</p>}
    {result.isPending ? <p role="status">Termine werden geladen …</p>
      : result.isError ? <button type="button" className="underline" onClick={() => void result.refetch()}>Termine erneut laden</button>
      : <>
        {status === 'upcoming' && query.data && <>
        <dl className="grid grid-cols-2 gap-3 [overflow-wrap:anywhere]">
          <div><dt className="text-sm text-muted-foreground">Bestätigte Termine</dt><dd className="font-display text-3xl">{query.data.count}</dd></div>
          <div><dt className="text-sm text-muted-foreground">Voraussichtlicher Umsatz</dt><dd className="font-display text-3xl">{formatCents(query.data.expectedCents)}</dd></div>
        </dl>
        <p className="mt-2 text-sm text-muted-foreground">Summe der gebuchten Leistungen vor Abzug bereits geleisteter Zahlungen.</p>
        </>}
        {!appointments.length ? <p className="mt-4">Keine passenden Termine.</p>
          : <ul className="mt-3 grid grid-cols-1 gap-2">
            {appointments.map((booking) => <li key={booking.id} className="market-appointment grid min-w-0 gap-3 [overflow-wrap:anywhere] sm:flex sm:flex-wrap sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="font-medium">{appointmentLabel(booking.startsAt, booking.timezone)} · {booking.salon}</p>
                <p className="text-sm text-muted-foreground">{[booking.customerName, booking.employeeName, booking.items.map(({ name }) => name).join(', ')].filter(Boolean).join(' · ')}</p>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="market-status" data-status={booking.status}>{statusLabel[booking.status]}</span>
                <span className="font-medium">{formatCents(booking.priceCents)}</span>
                {booking.payment && <BookingPaymentStatus payment={booking.payment} />}
              </div>
              <div className="w-full"><BookingStatusActions booking={booking} path={path} /></div>
            </li>)}
          </ul>}
        {status === 'upcoming' && query.data && query.data.count > query.data.appointments.length && <p className="text-sm">Die nächsten {query.data.appointments.length} Termine werden angezeigt.</p>}
        <Link className="mt-3 inline-flex min-h-11 items-center underline" href={`/unternehmen/${organizationId}?bereich=kalender`}>Zum Kalender</Link>
      </>}
  </Panel>;
}
