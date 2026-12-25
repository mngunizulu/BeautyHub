import { Link } from 'wouter';
import { Info } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BusinessWorkspace } from '@workspace/api-client-react';
import { Field, FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { appointmentLabel, dateInZone, getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';

type Start = { startsAt: string; endsAt: string[]; enabled: boolean };
const emptyMessages = {
  outside_window: 'Dieses Datum liegt außerhalb des Online-Buchungszeitraums.',
  closed: 'Für diesen Wochentag fehlen Öffnungszeiten am Standort.',
  no_staff: 'An diesem Standort gibt es keine aktiven Mitarbeitenden.',
  no_assignment: 'Dieser Leistung sind keine aktiven Mitarbeitenden am Standort zugeordnet.',
  no_working_hours: 'Die zugeordneten Mitarbeitenden haben an diesem Wochentag keine Arbeitszeiten.',
  no_contiguous_time: 'Leistungsdauer und Puffer passen in keinen durchgehenden Zeitraum aus Öffnungs- und Arbeitszeiten. Prüfe auch regelmäßige Pausen.',
  lead_time: 'Wegen des Mindestvorlaufs kann an diesem Tag kein passender Termin mehr online gebucht werden.',
  occupied: 'Termine, Sperrzeiten oder belegte Ressourcen lassen an diesem Tag keine passende Startzeit frei.',
};
type OnlineStarts = { starts: Start[]; emptyReason: keyof typeof emptyMessages | null };

export function OnlineSlots({ workspace, locationId, timezone, path }: {
  workspace: BusinessWorkspace; locationId: string; timezone: string; path: string;
}) {
  const modePath = `/api/organizations/${workspace.id}/online-scheduling-mode`;
  const client = useQueryClient();
  const [nextMode, setNextMode] = useState<boolean | null>(null);
  const mode = useQuery({
    queryKey: [modePath],
    queryFn: ({ signal }) => getBookingData<{ strict: boolean }>(modePath, signal),
  });
  const switchMode = useMutation({
    mutationFn: (strict: boolean) => sendBookingData<{ strict: boolean }>(modePath, {
      strict, expectedStrict: mode.data?.strict,
    }, 'PUT'),
    onSuccess: async (saved) => {
      client.setQueryData([modePath], saved);
      setNextMode(null);
      await client.invalidateQueries({
        predicate: ({ queryKey }) => typeof queryKey[0] === 'string' &&
          (queryKey[0].endsWith('/online-slots') || queryKey[0].endsWith('/available-dates')),
      });
    },
    onError: () => { void mode.refetch(); },
  });
  const services = workspace.services.filter((service) => service.locationId === locationId &&
    !service.archived && service.published && service.onlineBooking);
  const [serviceId, setServiceId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [date, setDate] = useState(() => dateInZone(timezone));
  const service = services.find(({ id }) => id === serviceId) ?? services[0];
  const item = { serviceId: service?.id, variantId: variantId || undefined };
  const query = useQuery({
    queryKey: [path, item, date],
    enabled: !!service && /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= dateInZone(timezone),
    queryFn: () => sendBookingData<OnlineStarts>(path, { item, date }),
  });
  const change = useMutation({
    mutationFn: ({ startsAt, enabled }: Pick<Start, 'startsAt' | 'enabled'>) =>
      sendBookingData(path, { item, startsAt, enabled }, 'PUT'),
    onSettled: () => query.refetch(),
  });
  const time = (value: string) => new Intl.DateTimeFormat('de-DE', { timeStyle: 'short', timeZone: timezone }).format(new Date(value));
  return <section aria-labelledby="online-slots-heading" className="space-y-3 rounded-xl border border-border p-4">
    <h3 id="online-slots-heading" className="font-display text-2xl">Online-Termine freigeben</h3>
    <p className="text-sm text-muted-foreground">Die Zeiten ergeben sich aus Leistungsdauer, Puffern, Arbeitszeiten und bestehenden Terminen. Entferne ein Häkchen, um diese Startzeit für alle Varianten der Leistung online auszublenden.</p>
    <div className="space-y-2 border-b border-border pb-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={mode.data?.strict ?? false} disabled={!mode.data || switchMode.isPending}
          onChange={(event) => { switchMode.reset(); setNextMode(event.target.checked); }} />
        Strenge Terminvergabe aktivieren
      </label>
      <details className="text-sm text-muted-foreground">
        <summary className="w-fit cursor-pointer">
          <Info aria-hidden className="mx-1 inline size-4" /> Terminvergabe erklärt
        </summary>
        <p className="mt-2"><strong>Strenge Terminvergabe.</strong> Feste Startzeiten je Fachkraft ab Beginn ihrer Arbeitszeit am Standort und nach regelmäßigen Pausen. Leistungsdauer, Vor- und Nachbereitung bestimmen den Abstand. Belegte Zeiten verschieben das Raster nicht.</p>
        <p className="mt-1"><strong>Flexible Terminvergabe.</strong> Startzeiten im 15-Minuten-Raster und direkt nach Arbeitsunterbrechungen oder belegten Zeiten, sofern der Termin passt.</p>
      </details>
      {mode.isError && <button type="button" className="text-sm underline" onClick={() => void mode.refetch()}>Terminvergabe erneut laden</button>}
      <Dialog open={nextMode !== null} onOpenChange={(open) => {
        if (!open && !switchMode.isPending) setNextMode(null);
      }}>
        <DialogContent>
          <DialogTitle>{nextMode ? 'Strenge' : 'Flexible'} Terminvergabe aktivieren?</DialogTitle>
          <DialogDescription>Die Änderung gilt ab dem Speichern für alle künftig angebotenen Online-Startzeiten an allen Standorten dieses Betriebs. Bereits gebuchte Termine behalten ihre Uhrzeit.</DialogDescription>
          <FormStatus error={switchMode.error ? errorText(switchMode.error) : null} />
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" className="text-sm underline" disabled={switchMode.isPending} onClick={() => setNextMode(null)}>Abbrechen</button>
            <PrimaryButton type="button" testId="confirm-online-scheduling-mode" disabled={switchMode.isPending || !mode.data} onClick={() => {
              if (nextMode !== null) switchMode.mutate(nextMode);
            }}>Wechsel bestätigen</PrimaryButton>
          </div>
        </DialogContent>
      </Dialog>
    </div>
    {!service ? <p className="text-sm">Aktiviere zuerst die Online-Buchung für eine öffentliche Leistung an diesem Standort.</p> : <>
      <fieldset disabled={change.isPending} className="grid gap-3 sm:grid-cols-3">
        <Field id="online-slot-service" label="Leistung">
          <select id="online-slot-service" className={inputCls} value={service.id} onChange={(event) => {
            setServiceId(event.target.value); setVariantId(''); change.reset();
          }}>
            {services.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>
        {!!service.variants.length && <Field id="online-slot-variant" label="Variante für die Vorschau">
          <select id="online-slot-variant" className={inputCls} value={variantId} onChange={(event) => {
            setVariantId(event.target.value); change.reset();
          }}>
            <option value="">Standard</option>
            {service.variants.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </Field>}
        <Field id="online-slot-date" label="Datum für Online-Termine">
          <input id="online-slot-date" type="date" className={inputCls} min={dateInZone(timezone)} value={date}
            onChange={(event) => { setDate(event.target.value); change.reset(); }} />
        </Field>
      </fieldset>
      {query.isFetching && <p role="status" className="text-sm">Zeiten werden geladen …</p>}
      {query.isError && <button type="button" className="underline" onClick={() => void query.refetch()}>Zeiten erneut laden</button>}
      {query.data?.emptyReason && <div role="status" className="space-y-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
        <p>{emptyMessages[query.data.emptyReason]}</p>
        <div className="flex flex-wrap gap-4">
          <Link className="underline" href={`/unternehmen/${workspace.id}?bereich=team`}>Arbeitszeiten prüfen</Link>
          <Link className="underline" href={`/unternehmen/${workspace.id}?bereich=leistungen`}>Leistungszuordnung prüfen</Link>
          <Link className="underline" href={`/unternehmen/${workspace.id}?bereich=zeiten`}>Öffnungszeiten prüfen</Link>
        </div>
      </div>}
      <fieldset className="flex flex-wrap gap-2" disabled={change.isPending}>
        <legend className="sr-only">Buchbare Startzeiten</legend>
        {query.data?.starts.map((slot) => <label key={slot.startsAt} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
          <input type="checkbox" checked={change.isPending && change.variables?.startsAt === slot.startsAt ? change.variables.enabled : slot.enabled} onChange={(event) => change.mutate({ startsAt: slot.startsAt, enabled: event.target.checked })}
            aria-label={appointmentLabel(slot.startsAt, timezone) + ' · ' + slot.startsAt.slice(11, 16) + ' UTC'} />
          <span>{time(slot.startsAt)}–{slot.endsAt.map(time).join(' / ')}</span>
        </label>)}
      </fieldset>
      <FormStatus error={change.error ? errorText(change.error) : null} success={change.isSuccess ? 'Startzeit aktualisiert.' : null} />
    </>}
  </section>;
}
