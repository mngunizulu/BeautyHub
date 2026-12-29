import { TariffFeature, useWorkspaceTariff } from '@/components/tariff-lock';
import { customFetch, type BusinessWorkspace } from '@workspace/api-client-react';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText, statusOf } from '@/lib/api';
import { appointmentLabel, getBookingData, sendBookingData, statusLabel, type Booking } from '@/lib/booking';

type Customer = {
  id: string; locationId?: string | null; revision: number; name: string; email: string; phone: string; notes: string;
  contactPreference: 'none' | 'email' | 'phone'; tags: string[]; completedVisits?: number;
};
type Visit = Pick<Booking, 'startsAt' | 'status' | 'salon' | 'timezone' | 'items'> & { bookingId: string; name?: string };

type CrmLocation = Pick<BusinessWorkspace['locations'][number], 'id' | 'name'>;

export function PrivateCrm({ organizationId, locations }: { organizationId: string; locations?: CrmLocation[] }) {
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [minVisits, setMinVisits] = useState('');
  const tariff = useWorkspaceTariff();
  const [selected, setSelected] = useState<Customer | 'new'>();
  const path = `/api/organizations/${organizationId}/crm-customers`;
  const params = new URLSearchParams({ q, tag });
  if (tariff?.entitlements.advancedCrmFilters !== 'upgrade' && /^\d{1,4}$/.test(minVisits)) params.set('minVisits', minVisits);
  const list = useQuery({ queryKey: [path, q, tag, minVisits], queryFn: ({ signal }) => getBookingData<Customer[]>(`${path}?${params}`, signal) });
  return <div className="space-y-6">
    <Panel title="Private Kundenkartei" className="mobile-workflow-panel">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="crm-search" label="Name, E-Mail oder Telefon">
          <input id="crm-search" type="search" className={inputCls} maxLength={100} value={q} onChange={(event) => setQ(event.target.value)} />
        </Field>
        <Field id="crm-tag" label="Schlagwort filtern">
          <input id="crm-tag" className={inputCls} maxLength={40} value={tag} onChange={(event) => setTag(event.target.value)} />
        </Field>
        <TariffFeature feature="advancedCrmFilters" label="Erweiterte Kundenfilter"><Field id="crm-min-visits" label="Mindestanzahl abgeschlossener Besuche">
          <input id="crm-min-visits" type="number" min={0} max={9999} step={1} className={inputCls} value={minVisits}
            onChange={(event) => setMinVisits(event.target.value)} />
        </Field></TariffFeature>
      </div>
      <button type="button" className="mt-4 min-h-11 underline" onClick={() => setSelected('new')}>Kundenprofil anlegen</button>
      {list.isPending ? <p role="status">Kunden werden geladen …</p>
        : list.isError ? <div className="mt-3">
          <FormStatus error={errorText(list.error)} />
          {minVisits ? <button type="button" className="underline" onClick={() => setMinVisits('')}>Besuchsfilter zurücksetzen</button>
            : <button type="button" className="underline" onClick={() => list.refetch()}>Erneut laden</button>}
        </div>
        : !list.data.length ? <p className="mt-3">Keine passenden Kundenprofile.</p>
        : <ul className="mt-3 divide-y divide-border">{list.data.map((customer) => <li key={customer.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2 [overflow-wrap:anywhere]">
          <button type="button" className="min-h-11 max-w-full basis-full text-left underline sm:basis-auto" onClick={() => setSelected(customer)}>{customer.name}</button>
          <span className="text-sm text-muted-foreground">{customer.completedVisits ?? 0} abgeschlossene Besuche</span>
          {!!customer.tags.length && <span className="text-sm text-muted-foreground">{customer.tags.join(', ')}</span>}
        </li>)}</ul>}
    </Panel>
    {selected && <CustomerEditor key={selected === 'new' ? 'new' : `${selected.id}/${selected.revision}`}
      path={path} locations={locations} customer={selected === 'new' ? undefined : selected} onSave={setSelected} />}
  </div>;
}

function CustomerEditor({ path, customer, locations, onSave }: {
  path: string; customer?: Customer; locations?: CrmLocation[]; onSave: (value: Customer) => void;
}) {
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (data: Record<string, unknown>) => sendBookingData<Customer>(customer ? `${path}/${customer.id}` : path,
      { ...data, ...(customer ? { revision: customer.revision } : {}) }, customer ? 'PUT' : 'POST'),
    onSuccess: (value) => { onSave(value); return qc.invalidateQueries({ queryKey: [path] }); },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    save.mutate({
      name: fields.get('name'), email: fields.get('email'), phone: fields.get('phone'), notes: fields.get('notes'),
      contactPreference: fields.get('contactPreference'),
      ...(locations ? { locationId: fields.get('locationId') || null } : {}),
      tags: String(fields.get('tags')).split(',').map((tag) => tag.trim()).filter(Boolean),
    });
  };
  return <Panel className="mobile-workflow-panel" title={customer ? `Kundenprofil · ${customer.name}` : 'Neues Kundenprofil'}>
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="crm-name" label="Name"><input id="crm-name" name="name" className={inputCls} maxLength={100} defaultValue={customer?.name} required /></Field>
        <Field id="crm-email" label="E-Mail"><input id="crm-email" type="email" name="email" className={inputCls} defaultValue={customer?.email} maxLength={254} /></Field>
        <Field id="crm-phone" label="Telefon"><input id="crm-phone" type="tel" name="phone" className={inputCls} defaultValue={customer?.phone} maxLength={50} /></Field>
        <Field id="crm-contact" label="Bevorzugter Kontakt">
          <select id="crm-contact" name="contactPreference" className={inputCls} defaultValue={customer?.contactPreference ?? 'none'}>
            <option value="none">Keine Angabe</option><option value="email">E-Mail</option><option value="phone">Telefon</option>
          </select>
        </Field>
      </div>
      {locations && <Field id="crm-location" label="Filiale">
        <select id="crm-location" name="locationId" className={inputCls} defaultValue={customer?.locationId ?? ''}>
          <option value="">Ohne Filialzuordnung</option>
          {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
        </select>
      </Field>}
      <Field id="crm-tags" label="Schlagwörter (mit Komma trennen)">
        <input id="crm-tags" name="tags" className={inputCls} defaultValue={customer?.tags.join(', ')} maxLength={840} />
      </Field>
      <Field id="crm-notes" label="Private Notizen und Wünsche">
        <textarea id="crm-notes" name="notes" className={inputCls} rows={4} maxLength={8000} defaultValue={customer?.notes} />
      </Field>
      <PrimaryButton testId="save-crm-customer" pending={save.isPending} disabled={save.isPending}>Kundenprofil speichern</PrimaryButton>
      <FormStatus error={save.error ? errorText(save.error) : null} />
    </form>
    {customer && <>
      <VisitHistory key={customer.id} path={`${path}/${customer.id}/appointments`} />
      <CustomerAttachments path={`${path}/${customer.id}/attachments`} />
    </>}
  </Panel>;
}

type AccessView = { canGrant: boolean; assignments: { membershipId: string; locationId: string }[] };

export function CrmLocationAccess({ workspace }: { workspace: BusinessWorkspace }) {
  const path = `/api/organizations/${workspace.id}/crm-location-access`;
  const access = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<AccessView>(path, signal) });
  const save = useMutation({
    mutationFn: ({ memberId, locationId, enabled }: { memberId: string; locationId: string; enabled: boolean }) =>
      sendBookingData(`${path}/${memberId}/locations/${locationId}`, undefined, enabled ? 'PUT' : 'DELETE'),
    onSuccess: () => access.refetch(),
  });
  const employees = workspace.memberships.filter(({ role, status }) => role === 'employee' && status === 'active');
  return <Panel title="Filialzugriff auf Kundenkontakte">
    <p className="mb-3 text-sm">Freigegebene Mitarbeitende können Name und Kontaktdaten der ausgewählten Filialen lesen.</p>
    {access.isPending && <p role="status">Freigaben werden geladen …</p>}
    {access.data?.canGrant === false && <p className="mb-3 text-sm">Neue Freigaben sind ab Professional verfügbar.</p>}
    {access.data && employees.map((member) => {
      const enabledLocations = new Set(access.data?.assignments.filter(({ membershipId }) => membershipId === member.id)
        .map(({ locationId }) => locationId));
      return <fieldset key={member.id} className="mb-3 rounded-xl border p-3" disabled={save.isPending}>
        <legend className="px-1 font-medium">{member.displayName}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {workspace.locations.map((location) => {
            const enabled = enabledLocations.has(location.id);
            return <label key={location.id} className="flex items-center gap-2">
              <input type="checkbox" checked={enabled} disabled={!access.data?.canGrant && !enabled}
                onChange={(event) => save.mutate({ memberId: member.id, locationId: location.id, enabled: event.target.checked })} />
              {location.name}
            </label>;
          })}
        </div>
      </fieldset>;
    })}
    {access.data && !employees.length && <p>Es gibt noch keine aktiven Mitarbeitenden mit Konto.</p>}
    <FormStatus error={save.error || access.error ? errorText(save.error ?? access.error) : null} />
  </Panel>;
}

export function BranchCrm({ organizationId, hideForbidden = false }: { organizationId: string; hideForbidden?: boolean }) {
  const [q, setQ] = useState('');
  const path = `/api/organizations/${organizationId}/crm-branch-customers?` + new URLSearchParams({ q });
  const list = useQuery({ queryKey: [path], retry: false,
    queryFn: ({ signal }) => getBookingData<Pick<Customer, 'id' | 'name' | 'email' | 'phone' | 'contactPreference'>[]>(path, signal),
  });
  if (hideForbidden && statusOf(list.error) === 403) return null;
  return <Panel title="Kundenkontakte meiner Filialen">
    <Field id="branch-crm-search" label="Name suchen">
      <input id="branch-crm-search" className={inputCls} type="search" maxLength={100}
        value={q} onChange={(event) => setQ(event.target.value)} />
    </Field>
    {list.isPending && <p role="status">Kundenkontakte werden geladen …</p>}
    {list.data && (list.data.length ? <ul className="mt-3 space-y-2">{list.data.map((customer) => <li key={customer.id}>
      <strong>{customer.name}</strong>{customer.email && ' · ' + customer.email}{customer.phone && ' · ' + customer.phone}
    </li>)}</ul> : <p className="mt-3">Keine passenden Kundenkontakte.</p>)}
    <FormStatus error={list.error ? errorText(list.error) : null} />
  </Panel>;
}


type EditableContact = Pick<Customer, 'id' | 'name' | 'email' | 'phone' | 'contactPreference' | 'revision'>;

export function DelegatedContacts({ organizationId }: { organizationId: string }) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<EditableContact>();
  const path = '/api/organizations/' + organizationId + '/crm-delegated-profiles';
  const list = useQuery({ queryKey: [path, search], queryFn: ({ signal }) =>
    getBookingData<EditableContact[]>(path + '?' + new URLSearchParams({ q: search }), signal) });
  const save = useMutation({ mutationFn: ({ id, ...data }: EditableContact) =>
    sendBookingData(path + '/' + id, data, 'PUT'),
    onSuccess: async () => { setDraft(undefined); await list.refetch(); } });
  return <Panel title="Kundenprofile meiner Filialen">
    <Field id="delegated-contact-search" label="Nach Name suchen"><input id="delegated-contact-search" type="search" maxLength={100}
      className={inputCls} value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
    {list.data?.length === 0 && <p>Keine passenden Kontakte.</p>}
    <ul className="mt-3 space-y-2">{list.data?.map((row) => <li key={row.id}>
      <button type="button" className="underline" onClick={() => { save.reset(); setDraft(row); }}>{row.name} bearbeiten</button>
    </li>)}</ul>
    {draft && <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); save.mutate(draft); }}>
      <Field id="delegate-contact-name" label="Name"><input id="delegate-contact-name" className={inputCls} required maxLength={100} value={draft.name}
        onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
      <Field id="delegate-contact-email" label="E-Mail"><input id="delegate-contact-email" className={inputCls} type="email" maxLength={254} value={draft.email}
        onChange={(event) => setDraft({ ...draft, email: event.target.value })} /></Field>
      <Field id="delegate-contact-phone" label="Telefon"><input id="delegate-contact-phone" className={inputCls} type="tel" maxLength={50} value={draft.phone}
        onChange={(event) => setDraft({ ...draft, phone: event.target.value })} /></Field>
      <Field id="delegate-contact-preference" label="Bevorzugter Kontaktweg"><select id="delegate-contact-preference" className={inputCls} value={draft.contactPreference}
        onChange={(event) => setDraft({ ...draft, contactPreference: event.target.value as EditableContact['contactPreference'] })}>
        <option value="none">Keine Angabe</option><option value="phone">Telefon</option><option value="email">E-Mail</option>
      </select></Field>
      <button className="underline" disabled={save.isPending}>Speichern</button>
      <button className="ml-3 underline" type="button" onClick={() => setDraft(undefined)}>Abbrechen</button>
    </form>}
    <FormStatus error={list.error || save.error ? errorText(list.error ?? save.error) : null} />
  </Panel>;
}

function VisitHistory({ path }: { path: string }) {
  const [bookingId, setBookingId] = useState('');
  const qc = useQueryClient();
  const history = useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => getBookingData<{ history: Visit[]; candidates: Visit[] }>(path, signal),
  });
  const change = useMutation({
    mutationFn: ({ id, method }: { id: string; method: 'PUT' | 'DELETE' }) => sendBookingData(`${path}/${id}`, undefined, method),
    onSuccess: () => { setBookingId(''); return qc.invalidateQueries({ queryKey: [path] }); },
  });
  return <section className="mt-6 space-y-3 border-t border-border pt-4" aria-labelledby="crm-history">
    <h3 className="font-medium" id="crm-history">Terminhistorie</h3>
    {history.isPending ? <p role="status">Termine werden geladen …</p>
      : history.isError ? <button type="button" className="underline" onClick={() => history.refetch()}>Termine erneut laden</button>
      : <>
        <ul className="space-y-2">{history.data.history.map((entry) => <li key={entry.bookingId}>
          {appointmentLabel(entry.startsAt, entry.timezone)} · {entry.salon} · {entry.items.map((item) => item.name).join(', ')} · {statusLabel[entry.status]}
          <button type="button" className="ml-3 underline" disabled={change.isPending}
            onClick={() => change.mutate({ id: entry.bookingId, method: 'DELETE' })}>Zuordnung lösen</button>
        </li>)}</ul>
        {!history.data.history.length && <p>Keine zugeordneten Termine.</p>}
        {!!history.data.candidates.length && <>
          <Field id="crm-appointment" label="Vorhandenen Termin zuordnen">
            <select id="crm-appointment" className={inputCls} value={bookingId} onChange={(event) => setBookingId(event.target.value)}>
              <option value="">Termin auswählen</option>
              {history.data.candidates.map((entry) => <option key={entry.bookingId} value={entry.bookingId}>
                {appointmentLabel(entry.startsAt, entry.timezone)} · {entry.name} · {entry.salon}
              </option>)}
            </select>
          </Field>
          <PrimaryButton type="button" testId="link-crm-appointment" disabled={!bookingId || change.isPending}
            onClick={() => change.mutate({ id: bookingId, method: 'PUT' })}>Termin zuordnen</PrimaryButton>
        </>}
      </>}
    <FormStatus error={change.error ? errorText(change.error) : null} />
  </section>;
}

function CustomerAttachments({ path }: { path: string }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: [path], queryFn: ({ signal }) =>
    getBookingData<{ id: string; name: string }[]>(path, signal) });
  const [validation, setValidation] = useState('');
  const upload = useMutation({
    mutationFn: (file: File) => customFetch(path, { method: 'POST', body: file,
      headers: { 'Content-Type': 'application/pdf', 'X-Attachment-Name': encodeURIComponent(file.name) } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [path] }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => sendBookingData(`${path}/${id}`, undefined, 'DELETE'),
    onSuccess: () => qc.invalidateQueries({ queryKey: [path] }),
  });
  const download = useMutation({
    mutationFn: async (entry: { id: string; name: string }) => {
      const blob = await customFetch<Blob>(`${path}/${entry.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = entry.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidation('');
    const form = event.currentTarget;
    const file = new FormData(form).get('pdf');
    if (!(file instanceof File) || file.type !== 'application/pdf' || !file.size || file.size > 768 * 1024) {
      setValidation('Bitte eine PDF-Datei bis 768 KiB auswählen.');
      return;
    }
    upload.mutate(file, { onSuccess: () => form.reset() });
  };
  const error = upload.error ?? remove.error ?? download.error;
  return <section className="mt-6 space-y-3 border-t border-border pt-4" aria-labelledby="crm-files-heading">
    <h3 id="crm-files-heading" className="font-medium">Private Dokumente</h3>
    {list.isError && <button type="button" className="underline" onClick={() => list.refetch()}>Dokumente erneut laden</button>}
    <form className="space-y-2" onSubmit={submit}>
      <Field id="crm-file" label="PDF-Dokument (bis 768 KiB)">
        <input id="crm-file" className={inputCls} name="pdf" type="file" accept="application/pdf" required />
      </Field>
      <PrimaryButton testId="crm-upload" pending={upload.isPending} disabled={upload.isPending || (list.data?.length ?? 0) >= 8}>Dokument hochladen</PrimaryButton>
    </form>
    <ul className="space-y-2">{list.data?.map((entry) => <li className="flex flex-wrap gap-3" key={entry.id}>
      <button type="button" className="break-all underline" disabled={download.isPending} onClick={() => download.mutate(entry)}>{entry.name}</button>
      <button type="button" className="underline" disabled={remove.isPending}
        onClick={() => { if (window.confirm('Dokument wirklich entfernen?')) remove.mutate(entry.id); }}>Entfernen</button>
    </li>)}</ul>
    <FormStatus error={validation || (error ? errorText(error) : null)} />
  </section>;
}
