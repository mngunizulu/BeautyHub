import { TariffFeature, TariffLock, useWorkspaceTariff } from '@/components/tariff-lock';
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { customFetch, type BusinessWorkspace, type OrganizationAnalytics } from '@workspace/api-client-react';
import { Field, FormStatus, Panel, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { dateInZone, getBookingData } from '@/lib/booking';
import { formatCents } from '@/lib/format';

type LocationMetrics = OrganizationAnalytics['locations'][number];
const number = new Intl.NumberFormat('de-DE');
const occupancy = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 });
const cell = 'px-3 py-2 tabular-nums';

export function BusinessAnalytics({ workspace }: { workspace: BusinessWorkspace }) {
  const [filters, setFilters] = useState(() => {
    const to = dateInZone('Europe/Berlin');
    return { from: to.slice(0, 7) + '-01', to, locationId: '', status: '' };
  });
  const [compared, setCompared] = useState<string[]>([]);
  const comparing = filters.locationId === "compare";
  const params = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.status) params.set('status', filters.status);
  if (comparing && compared.length) params.set('locationIds', [...compared].sort().join(','));
  else if (filters.locationId && !comparing) params.set('locationId', filters.locationId);
  const path = '/api/organizations/' + workspace.id + '/analytics?' + params;
  const days = (Date.parse(filters.to) - Date.parse(filters.from)) / 86400000;
  const valid = Number.isFinite(days) && days >= 0 && days < 366;
  const report = useQuery({
    queryKey: ['business-analytics', path], enabled: valid && (!comparing || compared.length > 0),
    queryFn: ({ signal }) => getBookingData<OrganizationAnalytics>(path, signal),
  });
  const download = useMutation({
    mutationFn: async () => {
      const file = await customFetch<Blob>(path.replace('/analytics?', '/analytics/export?'), { responseType: 'blob' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bookity-standortbericht-${filters.from}-${filters.to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  const data = report.data;
  const tariff = useWorkspaceTariff();
  const revenueLocked = tariff?.entitlements.revenueAnalytics === 'upgrade';
  const limitedToOneLocation = data?.multiLocationAnalytics === 'upgrade';
  const total = (key: keyof Omit<LocationMetrics, 'id' | 'name'>) =>
    data?.locations.reduce((sum, location) => sum + location[key], 0) ?? 0;

  function selectPeriod(period: 'day' | 'week' | 'month') {
    const location = workspace.locations.find(({ id }) => id === filters.locationId) ?? workspace.locations[0];
    const to = dateInZone(location?.timezone ?? 'Europe/Berlin');
    const monday = new Date(to + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const from = period === 'week' ? monday.toISOString().slice(0, 10) : period === 'month' ? to.slice(0, 7) + '-01' : to;
    setFilters({ ...filters, from, to });
  }

  return <div className="space-y-6">
    <Panel title="Standortberichte">
      <div className="mb-3 flex flex-wrap gap-3 text-sm" aria-label="Zeitraum auswählen">
        <button type="button" className="underline" onClick={() => selectPeriod('day')}>Heute</button>
        <button type="button" className="underline" onClick={() => selectPeriod('week')}>Diese Woche</button>
        <button type="button" className="underline" onClick={() => selectPeriod('month')}>Dieser Monat</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field id="report-from" label="Von"><input id="report-from" type="date" className={inputCls}
          value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} /></Field>
        <Field id="report-to" label="Bis"><input id="report-to" type="date" className={inputCls}
          value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} /></Field>
        <Field id="report-location" label="Standort"><select id="report-location" className={inputCls}
          value={filters.locationId} onChange={(event) => setFilters({ ...filters, locationId: event.target.value })}>
          <option value="">{limitedToOneLocation ? 'Erster Standort' : 'Alle Standorte'}</option>
          {(data && !limitedToOneLocation && workspace.locations.length > 1 || comparing) && <option value="compare">Standorte vergleichen</option>}
          {workspace.locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></Field>
        <Field id="report-status" label="Terminstatus"><select id="report-status" className={inputCls} value={filters.status}
          onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
          <option value="">Alle Status</option><option value="confirmed">Bestätigt</option><option value="completed">Abgeschlossen</option>
          <option value="cancelled">Storniert</option><option value="no_show">Nicht erschienen</option>
        </select></Field>
      </div>
      {comparing && <fieldset className="mt-3 flex flex-wrap gap-3">
        <legend className="mb-1 text-sm font-medium">Filialen für den Vergleich</legend>
        {workspace.locations.map(({ id, name }) => <label key={id} className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={compared.includes(id)} disabled={!compared.includes(id) && compared.length >= 100}
            onChange={(event) => setCompared(event.target.checked ? [...compared, id] : compared.filter((value) => value !== id))} />{name}
        </label>)}
      </fieldset>}
      {comparing && !compared.length && <p className="mt-2 text-sm">Wähle mindestens einen Standort.</p>}
      <p className="mt-3 text-sm text-muted-foreground">Termine zählen nach ihrem Startdatum. Zahlungen und Erstattungen zählen nach dem Erfassungsdatum, einschließlich simulierter Zahlungen. Bei Statusfilter entfallen Verkäufe ohne Terminbezug.</p>
      <p className="mt-1 text-sm text-muted-foreground">Offene Beträge sind der aktuelle Restbetrag bestätigter und abgeschlossener Termine im Zeitraum. Zahlungseingänge, Gutscheinabzug, Rückbuchungen und geschätzte No-Show-Gebühren werden separat ausgewiesen. Eingänge aus Gutscheinverkäufen und No-Show-Zahlungen zählen nach Erfassungsdatum und stehen außerhalb der Termin- und Waren-Nettozahlungen.</p>
      <FormStatus error={valid ? report.error ? errorText(report.error) : null : 'Wähle einen Zeitraum von höchstens 366 Tagen.'} />
      {valid && (!comparing || compared.length > 0) && report.isPending && <p role="status" className="mt-4">Bericht wird geladen …</p>}
      {report.isError && <button type="button" className="underline" onClick={() => report.refetch()}>Bericht erneut laden</button>}
      <div className="mt-3 space-y-2">
        <TariffFeature feature="multiLocationAnalytics" label="Standorte vergleichen" />
        <TariffFeature feature="utilizationAnalytics" label="Auslastungsanalysen" />
        <TariffFeature feature="advancedExports" label="Erweiterte Berichts-Exporte" />
        <TariffFeature feature="customerAnalytics" label="Erweiterte Kundenanalysen" />
        {revenueLocked && <TariffLock feature="revenueAnalytics" label="Umsatzberichte" />}
      </div>
      {data?.advancedExports === 'included' && !revenueLocked && <button type="button" className="mt-3 underline"
        disabled={download.isPending || report.isFetching} onClick={() => download.mutate()}>Standortbericht als CSV herunterladen</button>}
      <FormStatus error={download.error ? errorText(download.error) : null} />
      {data && !revenueLocked && <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div><dt>Termine</dt><dd className="font-semibold">{number.format(total('bookings'))}</dd></div>
        <div><dt>Abgeschlossen</dt><dd className="font-semibold">{number.format(total('completed'))}</dd></div>
        <div><dt>Buchungswert</dt><dd className="font-semibold">{formatCents(total('bookedValueCents'))}</dd></div>
        <div><dt>Wert abgeschlossener Leistungen</dt><dd className="font-semibold">{formatCents(total('completedValueCents'))}</dd></div>
        <div><dt>Offene Terminbeträge</dt><dd className="font-semibold">{formatCents(total('outstandingCents'))}</dd></div>
        <div><dt>Zahlungseingänge</dt><dd className="font-semibold">{formatCents(total('receivedCents'))}</dd></div>
        <div><dt>Netto nach Erstattungen</dt><dd className="font-semibold">{formatCents(total('receivedCents') - total('refundedCents'))}</dd></div>
      </dl>}
    </Panel>
    {data && <>
      {!revenueLocked && <Panel title={comparing ? "Filialvergleich · Auswahl" : filters.locationId ? "Einzelstandort" : limitedToOneLocation ? "Einzelstandort" : "Standorte · Gesamtbetrieb"}>
        {data.locations.length === 0 ? <p>Es sind noch keine Standorte eingerichtet.</p> : <div className="overflow-x-auto">
          <table className="w-full text-left text-sm whitespace-nowrap">
            <thead><tr className="border-b border-border">
              {['Standort', 'Termine', 'Abgeschlossen', 'Storniert', 'Nicht erschienen', 'Reservierte Min.', 'Abgeschlossene Leistungsmin.', 'Buchungswert', 'Wert abgeschlossen', 'Offen', 'Gutscheinabzug', 'Gutscheinrückbuchung', 'Geschätzte No-Show-Gebühren', 'Gutscheinverkauf erhalten', 'No-Show-Zahlung erhalten', 'Eingänge', 'Erstattungen', 'Netto'].map((label) =>
                <th scope="col" className={cell} key={label}>{label}</th>)}
            </tr></thead>
            <tbody>{data.locations.map((row) => <tr className="border-b border-border" key={row.id}>
              <th scope="row" className={cell}><button type="button" className="underline" aria-label={'Bericht für ' + row.name}
                onClick={() => setFilters({ ...filters, locationId: row.id })}>{row.name}</button></th>
              {[row.bookings, row.completed, row.cancelled, row.noShows, row.reservedMinutes, row.completedServiceMinutes].map((value, index) => <td className={cell} key={index}>{number.format(value)}</td>)}
              {[row.bookedValueCents, row.completedValueCents, row.outstandingCents, row.voucherAppliedCents, row.voucherRestoredCents, row.estimatedNoShowFeesCents, row.giftSaleReceivedCents, row.noShowReceivedCents]
                .map((value, index) => <td className={cell} key={'amount-' + index}>{formatCents(value)}</td>)}
              <td className={cell}>{formatCents(row.receivedCents)}</td><td className={cell}>{formatCents(row.refundedCents)}</td>
              <td className={cell}>{formatCents(row.receivedCents - row.refundedCents)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
      </Panel>}
      <Panel title="Mitarbeitende">
        {data.staffAnalytics === 'upgrade' ? <TariffLock feature="staffAnalytics" label="Mitarbeitendenauswertung" />
          : data.staffByLocation?.length ? <>
            <p className="mb-3 text-sm text-muted-foreground">Bei Teamterminen zählt pro Person höchstens ein Abschluss. Werte und Zahlungen werden anteilig nach Leistungspositionen zugeordnet.</p>
            <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
              <thead><tr className="border-b border-border">
                {['Name', 'Standort', 'Abschlüsse', 'Leistungsminuten', 'Buchungswert', 'Eingänge', 'Erstattungen', 'Auslastung'].map((label) =>
                  <th scope="col" className={cell} key={label}>{label}</th>)}
              </tr></thead>
              <tbody>{data.staffByLocation.map((row) => <tr key={row.locationId + row.id} className="border-b border-border">
                <th scope="row" className={cell}>{row.name}</th>
                <td className={cell}>{row.location}</td><td className={cell}>{number.format(row.completed)}</td>
                <td className={cell}>{number.format(row.minutes)}</td><td className={cell}>{formatCents(row.bookedValueCents)}</td>
                <td className={cell}>{formatCents(row.receivedCents)}</td><td className={cell}>{formatCents(row.refundedCents)}</td>
                <td className={cell}>{row.capacityMinutes > 0 ? occupancy.format(row.occupiedMinutes / row.capacityMinutes) : '–'}</td>
              </tr>)}</tbody>
            </table></div>
          </> : <p>Keine Termine oder geplante Kapazität im gewählten Zeitraum.</p>}
      </Panel>
      <Panel title="Leistungen">
        <p className="mb-2 text-sm text-muted-foreground">Bei mehreren Leistungen werden Terminzahlungen und Erstattungen nach den gebuchten Einzelpreisen aufgeteilt.</p>
        {data.services.length ? <ul className="space-y-2">{data.services.map((row) => <li key={row.id}>
          <strong>{row.name}</strong> · {number.format(row.completed)} erbrachte Leistungen · {formatCents(row.receivedCents - row.refundedCents)} netto
        </li>)}</ul> : <p>Keine erbrachten Leistungen oder Terminzahlungen im gewählten Zeitraum.</p>}
      </Panel>
      {workspace.role !== 'employee' && <Panel title="Neue und wiederkehrende Kunden">
        <p>{number.format(data.customers.new)} neu · {number.format(data.customers.repeat)} wiederkehrend</p>
        <p className="mt-2 text-sm text-muted-foreground">Gezählt werden Kundenkonten mit abgeschlossenem Termin. Der erste abgeschlossene Termin im Betrieb entscheidet über die Zuordnung.</p>
      </Panel>}
      <Panel title="Kapazitätsauslastung">
        <p className="mb-2 text-sm text-muted-foreground">Die Kapazität verwendet aktuelle Öffnungs- und Arbeitszeiten samt Sonderöffnungszeiten, Schließtagen, Pausen und Sperren. Der Statusfilter ändert diese Übersicht nicht. Als belegt zählen bestätigte und abgeschlossene Termine innerhalb dieser Zeiten.</p>
        <ul className="space-y-2">{data.locations.map((row) => <li key={row.id}>
          <strong>{row.name}</strong> · {row.capacityMinutes > 0
            ? <>{number.format(row.occupiedMinutes)} von {number.format(row.capacityMinutes)} Min. belegt
              {' · '}{new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 1 })
                .format(row.occupiedMinutes / row.capacityMinutes)}</>
            : 'Keine geplante Kapazität'}
        </li>)}</ul>
      </Panel>
      <Panel title="Aktueller Lagerbestand">
        <ul className="space-y-2">{data.locations.map((row) => <li key={row.id}>
          <strong>{row.name}</strong> · {number.format(row.units)} Einheiten · {number.format(row.lowStock)} Artikel mit niedrigem Bestand
          {' · '}{formatCents(row.inventoryValueCents)} geschätzter Warenwert · {number.format(row.unpricedUnits)} Einheiten ohne Einkaufspreis
        </li>)}</ul>
      </Panel>
      {workspace.role !== 'employee' && <Panel title="Marketing für den gesamten Betrieb">
        <p>{number.format(data.marketing.captures)} lokale Kampagnenaufzeichnungen · {number.format(data.marketing.recipients)} erfasste Kontakte</p>
      </Panel>}
    </>}
  </div>;
}
