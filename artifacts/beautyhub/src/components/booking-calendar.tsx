import { TariffFeature } from '@/components/tariff-lock';
import { BookingPaymentStatus } from "@/components/booking-payment-status";
import { CalendarOpeningRules } from "@/components/calendar-opening-rules";
import { BookingStatusActions } from "@/components/booking-status-actions";
import { OnlineSlots } from '@/components/online-slots';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BusinessWorkspace } from '@workspace/api-client-react';
import { RevenueReceipt } from '@/components/revenue-receipt';
import { PosVouchers } from '@/components/pos-vouchers';
import { RetailCheckout } from '@/components/retail-checkout';
import { AppointmentTransactions } from '@/components/appointment-transactions';
import { AppointmentPayments } from '@/components/appointment-payments';
import { CalendarMove } from '@/components/calendar-move';
import { ManualAppointment } from '@/components/manual-appointment';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { appointmentLabel, dateInZone, getBookingData, sendBookingData, statusLabel, type Booking } from '@/lib/booking';

function dayAt(value: string, zone: string) {
  return new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: zone }).format(new Date(value));
}

const minutes = (clock: string) => {
  const [hours, mins] = clock.split(':').map(Number);
  return (hours ?? 0) * 60 + (mins ?? 0);
};
const timeAt = (value: string, timeZone: string) => new Intl.DateTimeFormat('de-DE', {
  timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(new Date(value));

export function BusinessCalendar({ workspace, statusLocations, paymentLocations }: {
  workspace: BusinessWorkspace; statusLocations?: Set<string>; paymentLocations?: Set<string>;
}) {
  const delegate = workspace.role === 'employee';
  const [date, setDate] = useState(dateInZone(workspace.locations[0]?.timezone ?? 'Europe/Berlin'));
  const [period, setPeriod] = useState('week');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [dragged, setDragged] = useState<Booking>();
  const [moveTarget, setMoveTarget] = useState<{ booking: Booking; date: string }>();
  const qc = useQueryClient();
  const start = new Date(date + 'T00:00:00Z');
  if (period === 'month') start.setUTCDate(1);
  if (period === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  const end = new Date(start);
  if (period === 'month') end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + (period === 'week' ? 7 : 1));
  const startDay = start.toISOString().slice(0, 10);
  const endDay = end.toISOString().slice(0, 10);
  const path = `/api/organizations/${workspace.id}/booking-calendar`;
  const params = new URLSearchParams({
    from: new Date(+start - 14 * 3600000).toISOString(),
    to: new Date(+end + 14 * 3600000).toISOString(),
  });
  const list = useQuery({ queryKey: [path, startDay, endDay], refetchInterval: 15000, refetchOnWindowFocus: 'always', queryFn: ({ signal }) => getBookingData<Booking[]>(`${path}?${params}`, signal) });
  const waitlist = useQuery({ queryKey: [path, 'waitlist'], enabled: !delegate, queryFn: ({ signal }) =>
    getBookingData<{ locationId: string; date: string; salon: string; createdAt: string }[]>(`${path}/waitlist`, signal) });
  const filtered = list.data?.filter((booking) => {
    const day = dayAt(booking.startsAt, booking.timezone);
    return day >= startDay && day < endDay && (period !== 'day' || !statusFilter || booking.status === statusFilter) && (!selectedLocation || booking.locationId === selectedLocation) && (!employeeId || booking.employeeId === employeeId || booking.items.some((item) => item.employeeId === employeeId));
  });
  const days = Array.from({ length: (+end - +start) / 86400000 }, (_, index) =>
    new Date(+start + index * 86400000).toISOString().slice(0, 10));
  const rulesLocation = workspace.locations.find(({ id }) => id === selectedLocation);
  const canMove = (booking: Booking) => !delegate && booking.status === 'confirmed' && Date.parse(booking.startsAt) > Date.now();
  const dayColumns = new Map<string, { name: string; appointments: Booking[] }>();
  const byDay = new Map<string, Booking[]>();
  for (const booking of filtered ?? []) {
    const day = dayAt(booking.startsAt, booking.timezone);
    const group = byDay.get(day) ?? [];
    group.push(booking);
    byDay.set(day, group);
    const lines = booking.items.flatMap((item) => item.employeeId ? [{ id: item.employeeId, name: item.professionalName }] : []);
    const professionals = new Map([[booking.employeeId, booking.employeeName], ...lines.map(({ id, name }) => [id, name] as const)]);
    for (const [id, name] of professionals) {
      if (employeeId && employeeId !== id) continue;
      const column = dayColumns.get(id) ?? { name: name ?? 'Teammitglied', appointments: [] };
      column.appointments.push(booking);
      dayColumns.set(id, column);
    }
  }
  const staff = workspace.employees.filter((employee) => employee.active && (!employeeId || employee.id === employeeId)
    && (!selectedLocation || employee.locationId === selectedLocation));
  return <div className="space-y-6">
    {!delegate && <ManualAppointment workspace={workspace} onCreated={(value, locationId) => { setDate(value); setSelectedLocation(locationId); setEmployeeId(''); }} />}
    <Panel title="Terminkalender" className="mobile-workflow-panel">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>div]:min-w-0">
        <Field id="calendar-date" label="Datum" className="col-span-2 sm:col-span-1"><input id="calendar-date" type="date" className={inputCls} value={date}
          onChange={(event) => { if (event.target.value) setDate(event.target.value); }} /></Field>
        <Field id="calendar-period" label="Ansicht" className="col-span-2 sm:col-span-1"><select id="calendar-period" className={inputCls} value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="day">Tag</option><option value="week">Woche</option><option value="month">Monat</option>
        </select></Field>
        <Field id="calendar-location" label="Standort"><select id="calendar-location" className={inputCls} value={selectedLocation} onChange={(e) => { setSelectedLocation(e.target.value); setEmployeeId(''); }}>
          <option value="">Alle Standorte</option>
          {workspace.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select></Field>
        <Field id="calendar-employee" label="Teammitglied">
          <select id="calendar-employee" className={inputCls} value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Alle Mitarbeitenden</option>
            {workspace.employees.filter((entry) => !selectedLocation || entry.locationId === selectedLocation)
              .map((entry) => <option key={entry.id} value={entry.id}>{entry.displayName}</option>)}
          </select>
        </Field>
      </div>
      {period === 'day' && <Field id="calendar-status" label="Status" className="mt-3 sm:max-w-xs">
        <select id="calendar-status" className={inputCls} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="">Alle</option>
          {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </Field>}
      {!delegate && (rulesLocation ? <CalendarOpeningRules key={rulesLocation.id + date}
        path={`/api/organizations/${workspace.id}/locations/${rulesLocation.id}/calendar-rules`}
        date={date} days={days} timezone={rulesLocation.timezone} />
        : <p className="mt-3 text-sm text-muted-foreground">Wähle einen Standort, um Öffnungszeiten und Schließtage zu bearbeiten.</p>)}
      {dragged && <div className="mt-4 flex flex-wrap gap-2" aria-label="Termindatum für Verschiebung">
        {days.map((day) => <div key={day} className="rounded-lg border border-dashed border-primary px-3 py-2 text-sm"
          onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
          onDrop={(event) => {
            event.preventDefault();
            if (event.dataTransfer.getData('text/plain') !== dragged.id) return;
            setMoveTarget({ booking: dragged, date: day });
            setDragged(undefined);
          }}>{day}</div>)}
      </div>}
      {moveTarget && <CalendarMove key={`${moveTarget.booking.id}/${moveTarget.date}`} booking={moveTarget.booking}
        initialDate={moveTarget.date} path={path} onClose={() => setMoveTarget(undefined)}
        onComplete={(value) => { setDate(value); setMoveTarget(undefined); void qc.invalidateQueries({ queryKey: [path] }); }} />}
      {list.isPending ? <p role="status">Termine werden geladen …</p>
        : list.isError ? <button type="button" className="underline" onClick={() => list.refetch()}>Kalender erneut laden</button>
        : period !== 'day' ? <>
          <p className="mt-4 text-sm text-muted-foreground">Belegung nach regulären Arbeitszeiten. Pausen, Schließtage und freie Online-Termine können davon abweichen.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {days.map((day) => {
              const booked = (byDay.get(day) ?? []).filter(({ status }) => status !== 'cancelled');
              const weekday = new Date(day + 'T12:00:00Z').getUTCDay() || 7;
              const scheduled = staff.flatMap(({ workingHours }) => workingHours).filter((entry) => entry.weekday === weekday)
                .reduce((sum, entry) => sum + minutes(entry.closes) - minutes(entry.opens), 0);
              const occupied = booked.reduce((sum, booking) => sum + (Date.parse(booking.endsAt) - Date.parse(booking.startsAt)) / 60000, 0);
              const ratio = scheduled ? occupied / scheduled : null;
              const [tone, label] = !booked.length ? ['bg-muted', 'Keine Termine']
                : ratio === null ? ['bg-muted', 'Keine Arbeitszeit hinterlegt']
                : ratio >= 1 ? ['bg-red-100 text-red-950', 'Arbeitszeit belegt']
                : ratio >= .75 ? ['bg-amber-100 text-amber-950', 'Fast voll']
                : ['bg-blue-100 text-blue-950', 'Teilweise belegt'];
              return <button key={day} type="button" className={`rounded-lg border p-2 text-left text-sm ${tone}`}
                onClick={() => { setDate(day); setPeriod('day'); }}>
                <strong className="block">{new Intl.DateTimeFormat('de-DE', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'numeric' }).format(new Date(day + 'T12:00:00Z'))}</strong>
                <span className="block">{label}</span><span>{booked.length} {booked.length === 1 ? 'Termin' : 'Termine'}</span>
              </button>;
            })}
          </div>
        </> : !dayColumns.size ? <p className="mt-4">Keine Termine an diesem Tag.</p>
        : <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from(dayColumns, ([id, column]) => <section key={id} className="min-w-0">
            <h3 className="mb-2 font-semibold [overflow-wrap:anywhere]">{column.name}</h3>
            <ul className="grid gap-2">
              {column.appointments.map((booking) => (
<li key={booking.id} className="market-appointment min-w-0 space-y-2 [overflow-wrap:anywhere]" draggable={canMove(booking)}
            onDragStart={(event) => { event.dataTransfer.setData('text/plain', booking.id); event.dataTransfer.effectAllowed = 'move'; setDragged(booking); }}
            onDragEnd={() => setDragged(undefined)}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="basis-full font-medium">{timeAt(booking.startsAt, booking.timezone)}–{timeAt(booking.endsAt, booking.timezone)} · {booking.salon}</p>
              <span className="market-status" data-status={booking.status}>{statusLabel[booking.status]}{booking.status === 'cancelled' && booking.statusOrigin && (booking.statusOrigin === 'customer' ? ' · durch Kund:in' : ' · durch Betrieb')}</span>
              {booking.status === 'completed' && booking.payment && <BookingPaymentStatus payment={booking.payment} calendar />}
            </div>
            <p className="text-sm">{booking.items.map((item) => item.name).join(', ')}</p>
            {(!delegate || paymentLocations?.has(booking.locationId)) && <AppointmentPayments booking={booking} calendarPath={path} organizationId={workspace.id} delegate={delegate} />}
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-3 font-medium">Terminaktionen</summary>
            {booking.appointmentNote && <p className="whitespace-pre-wrap break-words text-sm">{booking.appointmentNote}</p>}

            {booking.status === 'confirmed' && <div className="flex flex-wrap gap-3 text-sm">
              {canMove(booking) && <button type="button" className="market-reschedule" onClick={() => setMoveTarget({ booking, date: dayAt(booking.startsAt, booking.timezone) })}>Verschieben</button>}
            </div>}
            {booking.status !== 'completed' && booking.payment && <BookingPaymentStatus payment={booking.payment} />}
            {!delegate && booking.status === 'no_show' && !!booking.noShowFeeCents && <RevenueReceipt organizationId={workspace.id}
              source={{ kind: 'no_show', bookingId: booking.id }} maxCents={booking.noShowFeeCents} />}
            {(!delegate || statusLocations?.has(booking.locationId)) && <BookingStatusActions booking={booking} path={path} owner={workspace.role === 'owner'} />}
            </details>
          </li>
              ))}
            </ul>
          </section>)}
        </div>}
    </Panel>
    {!delegate && <><TariffFeature feature="inventory" label="Produktverkauf"><RetailCheckout workspace={workspace} /></TariffFeature>
    <PosVouchers organizationId={workspace.id} locations={workspace.locations} />
    <AppointmentTransactions workspace={workspace} />
    <Panel title="Warteliste">
      {waitlist.isPending ? <p role="status">Warteliste wird geladen …</p>
        : waitlist.isError ? <button type="button" className="underline" onClick={() => waitlist.refetch()}>Warteliste erneut laden</button>
        : !waitlist.data.length ? <p>Keine Einträge.</p>
        : <ul className="space-y-2">{waitlist.data.map((entry, index) =>
          <li key={`${entry.locationId}/${entry.createdAt}/${index}`}>{entry.date} · {entry.salon}</li>)}</ul>}
    </Panel></>}
  </div>;
}

type Settings = {
  blocks: { id: string; startsAt: string; endsAt: string; reason: string; employeeId: string | null }[];
  resources: { id: string; name: string; serviceIds: string[] }[];
};

export function BookingSettings({ workspace }: { workspace: BusinessWorkspace }) {
  const [selected, setSelected] = useState(workspace.locations[0]?.id ?? '');
  const location = workspace.locations.find((entry) => entry.id === selected);
  return <Panel title="Online-Termine, Sperrzeiten und Ressourcen">
    <Field id="schedule-location" label="Standort">
      <select id="schedule-location" className={inputCls} value={selected} onChange={(event) => setSelected(event.target.value)}>
        {workspace.locations.map((entry) => <option value={entry.id} key={entry.id}>{entry.name}</option>)}
      </select>
    </Field>
    {location && <LocationSettings key={location.id} workspace={workspace} locationId={location.id} timezone={location.timezone} />}
  </Panel>;
}

function LocationSettings({ workspace, locationId, timezone }: { workspace: BusinessWorkspace; locationId: string; timezone: string }) {
  const path = `/api/organizations/${workspace.id}/locations/${locationId}/booking-settings`;
  const qc = useQueryClient();
  const query = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Settings>(path, signal) });
  const change = useMutation({
    mutationFn: ({ url, data, method }: { url: string; data?: unknown; method?: string }) => sendBookingData(path + url, data, method),
    onSuccess: () => qc.invalidateQueries({ queryKey: [path] }),
  });
  const staff = workspace.employees.filter((entry) => entry.locationId === locationId);
  const services = workspace.services.filter((entry) => entry.locationId === locationId && !entry.archived);
  const block = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const from = new Date(String(fields.get('from')) + 'Z');
    const to = new Date(String(fields.get('to')) + 'Z');
    change.mutate({ url: '/blocks', data: {
      reason: fields.get('reason'), employeeId: fields.get('employee') || undefined, startsAt: from.toISOString(), endsAt: to.toISOString(),
    } }, { onSuccess: () => form.reset() });
  };
  const resource = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    change.mutate({ url: '/resources', data: { name: fields.get('name'), serviceIds: fields.getAll('service') } }, { onSuccess: () => form.reset() });
  };
  return <div className="mt-5 space-y-6">
    <OnlineSlots workspace={workspace} locationId={locationId} timezone={timezone} path={path + '/online-slots'} />
    <form className="space-y-3" onSubmit={block}>
      <h3 className="font-medium">Sperrzeit hinzufügen</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1">Beginn (UTC)<input type="datetime-local" name="from" className={inputCls} required /></label>
        <label className="grid gap-1">Ende (UTC)<input type="datetime-local" name="to" className={inputCls} required /></label>
        <label className="grid gap-1">Teammitglied<select name="employee" className={inputCls}><option value="">Ganzer Standort</option>
          {staff.map((entry) => <option key={entry.id} value={entry.id}>{entry.displayName}</option>)}</select></label>
        <label className="grid gap-1">Grund<input name="reason" className={inputCls} maxLength={160} required /></label>
      </div>
      <PrimaryButton testId="add-booking-block" disabled={change.isPending}>Sperrzeit hinzufügen</PrimaryButton>
    </form>
    <ul className="space-y-2">{query.data?.blocks.map((entry) => <li key={entry.id}>
      {appointmentLabel(entry.startsAt, timezone)} – {appointmentLabel(entry.endsAt, timezone)} · {entry.reason}
      <button type="button" className="ml-3 underline" disabled={change.isPending}
        onClick={() => change.mutate({ url: `/blocks/${entry.id}`, method: 'DELETE' })}>Entfernen</button>
    </li>)}</ul>
    <form className="space-y-3" onSubmit={resource}>
      <h3 className="font-medium">Exklusive Ressource hinzufügen</h3>
      <label className="grid gap-1">Name<input name="name" className={inputCls} maxLength={100} required /></label>
      <fieldset className="space-y-1"><legend>Benötigt für</legend>
        {services.map((entry) => <label key={entry.id} className="flex gap-2"><input type="checkbox" name="service" value={entry.id} />{entry.name}</label>)}
      </fieldset>
      <PrimaryButton testId="add-booking-resource" disabled={change.isPending || !services.length}>Ressource hinzufügen</PrimaryButton>
    </form>
    <ul className="space-y-2">{query.data?.resources.map((entry) => <li key={entry.id}>
      {entry.name} · {services.filter((service) => entry.serviceIds.includes(service.id)).map((service) => service.name).join(', ')}
      <button type="button" className="ml-3 underline" disabled={change.isPending}
        onClick={() => change.mutate({ url: `/resources/${entry.id}`, method: 'DELETE' })}>Entfernen</button>
    </li>)}</ul>
    {query.isError && <button type="button" className="underline" onClick={() => query.refetch()}>Einstellungen erneut laden</button>}
    <FormStatus error={change.error ? errorText(change.error) : null} />
  </div>;
}
