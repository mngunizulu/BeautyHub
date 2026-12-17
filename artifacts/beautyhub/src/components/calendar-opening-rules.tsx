import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { appointmentLabel, getBookingData, sendBookingData } from '@/lib/booking';

type Rule = { id: string; fromDate: string; throughDate: string; kind: 'closed' | 'special'; opens: string | null; closes: string | null };
type Hours = { weekday: number; opens: string; closes: string };
type Preview = { affectedCount: number; appointments: { id: string; startsAt: string; endsAt: string }[] };

export function CalendarOpeningRules({ path, date, days, timezone }: {
  path: string; date: string; days: string[]; timezone: string;
}) {
  const qc = useQueryClient();
  const [fromDate, setFrom] = useState(date);
  const [throughDate, setThrough] = useState(date);
  const [kind, setKind] = useState<'closed' | 'special'>('closed');
  const [opens, setOpens] = useState('09:00');
  const [closes, setCloses] = useState('18:00');
  const rule = kind === 'special' ? { fromDate, throughDate, kind, opens, closes } : { fromDate, throughDate, kind };
  const draftKey = JSON.stringify(rule);
  const listing = useQuery({
    queryKey: [path, days[0], days.at(-1)],
    queryFn: ({ signal }) => getBookingData<{ rules: Rule[]; hours: Hours[] }>(
      path + '?' + new URLSearchParams({ fromDate: days[0]!, throughDate: days.at(-1)! }), signal),
  });
  const preview = useMutation({
    mutationFn: async () => ({ draftKey, ...await sendBookingData<Preview>(path + '/preview', rule) }),
  });
  const impact = preview.data?.draftKey === draftKey ? preview.data : undefined;
  const refresh = () => qc.invalidateQueries({ queryKey: [path] });
  const save = useMutation({
    mutationFn: (expectedAffectedCount: number) => sendBookingData(path, { rule, expectedAffectedCount }),
    onSuccess: async () => { preview.reset(); await refresh(); },
    onError: () => preview.reset(),
  });
  const remove = useMutation({
    mutationFn: (id: string) => sendBookingData(path + '/' + id, undefined, 'DELETE'),
    onSuccess: refresh,
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    save.reset();
    preview.mutate();
  }

  return <section className="mt-4 space-y-3 rounded-xl border border-border p-3" aria-label="Öffnungszeiten im Kalender">
    <h3 className="font-semibold">Öffnungszeiten und Schließtage</h3>
    <p className="text-sm">Schließtage haben Vorrang. Arbeitszeiten, Pausen und Sperrzeiten begrenzen die verfügbaren Termine zusätzlich.</p>
    {listing.isPending && <p role="status">Öffnungszeiten werden geladen …</p>}
    {listing.isError && <FormStatus error={errorText(listing.error)} />}
    {listing.data && <ul className="flex flex-wrap gap-2 text-sm" aria-label="Öffnungsregeln der angezeigten Tage">
      {days.map((day) => {
        const matching = listing.data.rules.filter((entry) => entry.fromDate <= day && day <= entry.throughDate);
        const closed = matching.some((entry) => entry.kind === 'closed');
        const special = matching.find((entry) => entry.kind === 'special');
        const regular = listing.data.hours.find((hour) => hour.weekday === (new Date(day + 'T00:00:00Z').getUTCDay() || 7));
        const active = closed ? undefined : special ?? regular;
        const style = !active ? 'bg-red-100 text-red-900' : special ? 'bg-blue-100 text-blue-900' : 'bg-green-100 text-green-900';
        const label = !active ? (closed ? 'Schließtag' : 'Ruhetag') : special ? 'Sonderöffnungszeit' : 'Regulär';
        return <li key={day} className={'rounded-md px-2 py-1 ' + style}>
          <time dateTime={day}>{day.slice(8)}.{day.slice(5, 7)}.</time> {label}{active && ' ' + active.opens + '–' + active.closes}
        </li>;
      })}
    </ul>}
    <form className="space-y-3" onSubmit={submit}>
      <fieldset className="grid gap-3 sm:grid-cols-3" disabled={save.isPending}>
        <Field id="opening-kind" label="Regel"><select id="opening-kind" className={inputCls} value={kind}
          onChange={(e) => setKind(e.target.value === 'closed' ? 'closed' : 'special')}>
          <option value="closed">Schließtage</option><option value="special">Sonderöffnungszeiten</option>
        </select></Field>
        <Field id="opening-from" label="Von"><input id="opening-from" className={inputCls} type="date" required value={fromDate}
          onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field id="opening-through" label="Bis einschließlich"><input id="opening-through" className={inputCls} type="date" required
          min={fromDate} value={throughDate} onChange={(e) => setThrough(e.target.value)} /></Field>
        {kind === 'special' && <>
          <Field id="opening-start" label="Öffnet"><input id="opening-start" className={inputCls} type="time" required value={opens}
            onChange={(e) => setOpens(e.target.value)} /></Field>
          <Field id="opening-end" label="Schließt"><input id="opening-end" className={inputCls} type="time" required value={closes}
            onChange={(e) => setCloses(e.target.value)} /></Field>
        </>}
      </fieldset>
      <PrimaryButton testId="calendar-rule-preview" type="submit" disabled={preview.isPending || save.isPending}>Auswirkungen prüfen</PrimaryButton>
      <FormStatus error={preview.error || save.error ? errorText(preview.error ?? save.error) : undefined} />
      {impact && <div className="space-y-2" aria-live="polite">
        <p>{impact.affectedCount} bestätigte Termine betroffen. Die Termine bleiben bestehen und können im Kalender einzeln bearbeitet werden.</p>
        {!!impact.appointments.length && <ul className="list-inside list-disc text-sm">
          {impact.appointments.map((appointment) => <li key={appointment.id}>{appointmentLabel(appointment.startsAt, timezone)}</li>)}
        </ul>}
        {impact.affectedCount > impact.appointments.length && <p className="text-sm">Die Vorschau zeigt die ersten {impact.appointments.length} Termine.</p>}
        <button type="button" className="underline" disabled={save.isPending || preview.isPending} onClick={() => save.mutate(impact.affectedCount)}>Regel speichern</button>
      </div>}
    </form>
    {listing.data?.rules.map((entry) => <div key={entry.id} className="flex flex-wrap items-baseline gap-2 text-sm">
      <span>{entry.fromDate} bis {entry.throughDate} · {entry.kind === 'closed' ? 'Geschlossen' : entry.opens + '–' + entry.closes}</span>
      <button type="button" className="underline" disabled={remove.isPending}
        onClick={() => { if (window.confirm('Öffnungsregel entfernen? Bestehende Termine bleiben bestehen.')) remove.mutate(entry.id); }}>Entfernen</button>
    </div>)}
    <FormStatus error={remove.error ? errorText(remove.error) : undefined} />
  </section>;
}
