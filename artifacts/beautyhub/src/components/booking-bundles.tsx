import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BusinessWorkspace } from '@workspace/api-client-react';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData, type BookingCartBundle, type SelectionItem } from '@/lib/booking';
import { formatCents, formatDuration } from '@/lib/format';
import { useLanguage } from '@/lib/language';

type Bundle = { id: string; locationId: string; name: string; description: string; priceCents: number; active: boolean };
type ManagedBundle = Bundle & { items: SelectionItem[] };
type Quote = {
  priceCents: number; comparisonCents: number | null; savingsCents: number | null; durationMinutes: number;
  items: { name: string; variantName: string | null; durationMinutes: number; priceCents: number | null }[];
};
const empty = () => ({ name: '', description: '', price: '', items: [{ serviceId: '' }, { serviceId: '' }] as SelectionItem[] });

export function BusinessBookingBundles({ workspace }: { workspace: BusinessWorkspace }) {
  const [pickedLocation, setPickedLocation] = useState('');
  const location = workspace.locations.find(({ id }) => id === pickedLocation) ?? workspace.locations[0];
  return <Panel title="Mehrleistungs-Pakete">
    {location ? <>
      <Field id="bundle-location" label="Standort">
        <select id="bundle-location" className={inputCls} value={location.id} onChange={(event) => setPickedLocation(event.target.value)}>
          {workspace.locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </Field>
      <BundleEditor key={location.id} workspace={workspace} locationId={location.id} slug={location.slug} />
    </> : <p>Lege zuerst einen Standort an.</p>}
  </Panel>;
}

function BundleEditor({ workspace, locationId, slug }: { workspace: BusinessWorkspace; locationId: string; slug: string }) {
  const path = `/api/organizations/${workspace.id}/booking-bundles`;
  const client = useQueryClient();
  const bundles = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<ManagedBundle[]>(path, signal) });
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState(empty);
  const [error, setError] = useState<string>();
  const services = workspace.services.filter((service) => service.locationId === locationId && !service.archived);
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: [path] }),
    client.invalidateQueries({ queryKey: ['/api/businesses/' + encodeURIComponent(slug) + '/booking-bundles'] }),
  ]);
  const save = useMutation({
    mutationFn: (terms: { name: string; description: string; priceCents: number; items: SelectionItem[] }) =>
      editing ? sendBookingData(path + '/' + editing, terms, 'PUT') : sendBookingData(path, { ...terms, locationId }),
    onSuccess: async () => { await refresh(); setEditing(undefined); setDraft(empty()); },
  });
  const toggle = useMutation({
    mutationFn: (bundle: Bundle) => sendBookingData(path + '/' + bundle.id, { active: !bundle.active }, 'PUT'),
    onSuccess: refresh,
  });
  const pending = save.isPending || toggle.isPending;
  return <div className="mt-4 space-y-4">
    <ul className="space-y-2">{bundles.data?.filter((bundle) => bundle.locationId === locationId).map((bundle) => <li key={bundle.id}
      className="flex flex-wrap justify-between gap-2">
      <span>{bundle.name} · {formatCents(bundle.priceCents)} · {bundle.active ? 'Veröffentlicht' : 'Entwurf'}</span>
      <div className="flex gap-3">
        <button type="button" className="underline" disabled={pending} onClick={() => {
          setEditing(bundle.id);
          setDraft({ name: bundle.name, description: bundle.description, price: (bundle.priceCents / 100).toFixed(2), items: bundle.items });
        }}>Bearbeiten</button>
        <button type="button" className="underline" disabled={pending} onClick={() => toggle.mutate(bundle)}>
          {bundle.active ? 'Pausieren' : 'Veröffentlichen'}
        </button>
      </div>
    </li>)}</ul>
    {services.length < 2 ? <p>Lege mindestens zwei Leistungen für diesen Standort an.</p> : <form onSubmit={(event) => {
      event.preventDefault();
      setError(undefined);
      const match = /^(\d{1,6})(?:[,.](\d{1,2}))?$/.exec(draft.price.trim());
      const priceCents = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : 0;
      if (priceCents < 1 || priceCents > 10000000) { setError('Gib einen gültigen Paketpreis in Euro ein.'); return; }
      if (new Set(draft.items.map(({ serviceId }) => serviceId)).size < 2) { setError('Wähle mindestens zwei verschiedene Leistungen.'); return; }
      save.mutate({ name: draft.name, description: draft.description, priceCents, items: draft.items });
    }}>
      <fieldset disabled={pending} className="space-y-3">
        <Field id="bundle-name" label="Paketname"><input id="bundle-name" className={inputCls} required maxLength={120}
          value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></Field>
        <Field id="bundle-description" label="Beschreibung"><textarea id="bundle-description" className={inputCls} maxLength={800}
          value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></Field>
        <Field id="bundle-price" label="Paketpreis in Euro"><input id="bundle-price" className={inputCls} inputMode="decimal" required
          value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} /></Field>
        {draft.items.map((item, index) => {
          const service = services.find(({ id }) => id === item.serviceId);
          const change = (next: SelectionItem) => setDraft({ ...draft, items: draft.items.map((row, i) => i === index ? next : row) });
          return <div key={index} className="grid gap-2 sm:grid-cols-2">
            <Field id={'bundle-service-' + index} label={'Leistung ' + (index + 1)}>
              <select id={'bundle-service-' + index} className={inputCls} required value={item.serviceId}
                onChange={(event) => change({ serviceId: event.target.value })}>
                <option value="">Bitte auswählen</option>
                {services.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </Field>
            {!!service?.variants.length && <Field id={'bundle-variant-' + index} label="Variante">
              <select id={'bundle-variant-' + index} className={inputCls} value={item.variantId ?? ''}
                onChange={(event) => change({ serviceId: item.serviceId, variantId: event.target.value || undefined })}>
                <option value="">Grundleistung</option>
                {service.variants.filter(({ id }) => !!id).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </Field>}
            {draft.items.length > 2 && <button type="button" className="justify-self-start underline" onClick={() =>
              setDraft({ ...draft, items: draft.items.filter((_, i) => i !== index) })}>Leistung {index + 1} entfernen</button>}
          </div>;
        })}
        {draft.items.length < 8 && <button type="button" className="block underline"
          onClick={() => setDraft({ ...draft, items: [...draft.items, { serviceId: '' }] })}>Weitere Leistung hinzufügen</button>}
        <PrimaryButton testId="save-booking-bundle" pending={save.isPending}>{editing ? 'Änderungen speichern' : 'Paketentwurf anlegen'}</PrimaryButton>
        {editing && <button type="button" className="ml-3 underline" onClick={() => { setEditing(undefined); setDraft(empty()); }}>Abbrechen</button>}
      </fieldset>
    </form>}
    <FormStatus error={error ?? (bundles.error || save.error || toggle.error ? errorText(bundles.error ?? save.error ?? toggle.error) : null)} />
  </div>;
}

export function PublicBookingBundles({ slug, onSelect }: {
  slug: string; onSelect: (bundle: BookingCartBundle) => void;
}) {
  const { t, language } = useLanguage();
  const [selected, setSelected] = useState<string>();
  const path = '/api/businesses/' + encodeURIComponent(slug) + '/booking-bundles';
  const bundles = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Bundle[]>(path, signal) });
  const quote = useQuery({ queryKey: [path, selected], enabled: !!selected,
    queryFn: ({ signal }) => getBookingData<Quote>(`${path}/${selected}/quote`, signal),
  });
  if (bundles.isError) return <button type="button" className="mt-6 underline" onClick={() => bundles.refetch()}>
    {t('Leistungspakete erneut laden', 'Reload service bundles')}
  </button>;
  if (!bundles.data?.length) return null;
  return <section className="mt-10 space-y-3" aria-labelledby="salon-booking-bundles">
    <h2 id="salon-booking-bundles" className="font-display text-3xl">{t('Mehrleistungs-Pakete', 'Service bundles')}</h2>
    <ul className="space-y-3">{bundles.data.map((bundle) => <li key={bundle.id} className="rounded-xl border p-4">
      <button type="button" className="font-semibold underline" aria-expanded={selected === bundle.id}
        onClick={() => setSelected(selected === bundle.id ? undefined : bundle.id)}>{bundle.name}</button>
      {bundle.description && <p>{bundle.description}</p>}
      <p>{t('Paketpreis', 'Bundle price')} · {formatCents(selected === bundle.id ? quote.data?.priceCents ?? bundle.priceCents : bundle.priceCents, language)}</p>
      {selected === bundle.id && <div className="mt-3 space-y-1">
        {quote.isPending && <p role="status">{t('Paketdetails werden geladen …', 'Loading bundle details…')}</p>}
        <FormStatus error={quote.error ? errorText(quote.error) : null} />
        {quote.data && <>
          <ul>{quote.data.items.map((item, index) => <li key={index}>
            {item.name}{item.variantName && ' · ' + item.variantName} · {formatDuration(item.durationMinutes)}
            {item.priceCents != null && ' · ' + formatCents(item.priceCents, language)}
          </li>)}</ul>
          {quote.data.comparisonCents != null && <p>{t('Summe der Einzelpreise', 'Total individual prices')} · {formatCents(quote.data.comparisonCents, language)}</p>}
          {quote.data.savingsCents != null && <p>{t('Ersparnis', 'Savings')} · {formatCents(quote.data.savingsCents, language)}</p>}
          <PrimaryButton type="button" testId="select-bundle-for-cart" onClick={() => {
            if (!quote.data) return;
            onSelect({ id: bundle.id, name: bundle.name, priceCents: quote.data.priceCents,
              items: quote.data.items.map((item) => ({ ...item, priceCents: item.priceCents ?? 0 })) });
          }}>{t('Paket in den Warenkorb', 'Add bundle to cart')}</PrimaryButton>
        </>}
      </div>}
    </li>)}</ul>
  </section>;
}
