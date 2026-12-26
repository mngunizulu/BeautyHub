import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import { formatCents } from '@/lib/format';

const path = '/api/ops/tariffs';
type Options = { enabled: string[]; profileLimit: number | null; emailLimit: number | null };
type Catalog = Record<string, Options>;
type State = { revision: number; published: Catalog; draft: Catalog | null;
  plans: { code: string; name: string; monthlyCents: number; locationLimit: number }[];
  features: { id: string; label: string; section: string; required: boolean }[] };
type Impact = { revision: number; changes: { code: string; id: string; label: string; before: string; after: string }[];
  issues: { code: string; feature: string; dependency: string }[];
  businesses: { id: string; name: string; code: string | null; demo: boolean; demoEnds: string | null; pendingPayment: boolean; access: Record<string, string>; nextAccess: Record<string, string> }[]; nextCursor: string | null };
type Audit = { rows: { actor: string; event: { revision: number; action: string; createdAt: string; beforeConfig: Catalog; afterConfig: Catalog } }[];
  nextCursor: number | null };

export function OperationsTariffs({ isOwner }: { isOwner: boolean }) {
  const cache = useQueryClient();
  const state = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<State>(path, signal) });
  const [edit, setEdit] = useState<{ revision: number; draft: Catalog }>();
  const [view, setView] = useState<'matrix' | 'impact' | 'audit'>('matrix');
  const [search, setSearch] = useState('');
  const [after, setAfter] = useState('');
  const [before, setBefore] = useState<number>();
  const [confirmation, setConfirmation] = useState<number>();
  const draft = edit?.draft ?? state.data?.draft ?? state.data?.published;
  const refresh = () => cache.invalidateQueries({ queryKey: [path] });
  const save = useMutation({
    mutationFn: () => sendBookingData(path + '/draft', { expectedRevision: edit!.revision, draft: edit!.draft }, 'PUT'),
    onSuccess: async () => { await refresh(); setEdit(undefined); },
  });
  const impact = useQuery({ queryKey: [path, 'impact', after, state.data?.revision], enabled: view === 'impact' && !edit && !!state.data?.draft,
    queryFn: ({ signal }) => getBookingData<Impact>(path + '/impact' + (after ? '?after=' + after : ''), signal) });
  const audit = useQuery({ queryKey: [path, 'audit', before], enabled: view === 'audit',
    queryFn: ({ signal }) => getBookingData<Audit>(path + '/audit' + (before ? '?before=' + before : ''), signal) });
  const publish = useMutation({
    mutationFn: (revision: number) => sendBookingData(path + '/publish', { reviewedRevision: revision, confirm: true }),
    onSuccess: async () => {
      setConfirmation(undefined);
      await Promise.all([refresh(), cache.invalidateQueries({ queryKey: ['public-business-plans'] })]);
    },
  });
  if (!state.data || !draft) return <Panel title="Tarife und Funktionsrechte">
    {state.isPending ? <p role="status">Tarife werden geladen …</p> : <FormStatus error={errorText(state.error)} />}
  </Panel>;
  const { plans, features } = state.data;
  const names = Object.fromEntries(plans.map(({ code, name }) => [code, name]));
  const update = (code: string, value: Options) =>
    setEdit({ revision: edit?.revision ?? state.data.revision, draft: { ...draft, [code]: value } });
  const busy = save.isPending || publish.isPending;
  return <Panel title="Tarife und Funktionsrechte">
    <p className="mb-3 text-sm">Die Veröffentlichung aktualisiert den Tarifkatalog und die angebundenen Funktionsrechte. Die Vorschau zeigt deren Wirkung je Betrieb.</p>
    <nav aria-label="Tarifverwaltung" className="mb-4 flex flex-wrap gap-3">
      {([['matrix', 'Tarifmatrix'], ['impact', 'Auswirkungen prüfen'], ['audit', 'Tarif-Auditverlauf']] as const).map(([id, label]) =>
        <button key={id} type="button" className="rounded-full border px-3 py-2 aria-pressed:bg-secondary" aria-pressed={view === id}
          disabled={busy} onClick={() => { setView(id); setConfirmation(undefined); setAfter(''); setBefore(undefined); }}>{label}</button>)}
    </nav>
    {view === 'matrix' && <>
      <label className="block text-sm">Funktion suchen<input className={inputCls} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <fieldset disabled={busy} className="my-4 overflow-x-auto">
        <legend className="sr-only">Tarifeinstellungen</legend>
        <table className="w-full min-w-[630px] text-left text-sm">
          <thead><tr><th scope="col">Funktion</th>{plans.map((plan) => <th scope="col" key={plan.code} className="p-2">
            {plan.name}<span className="block font-normal">{plan.code === 'enterprise' ? 'Auf Anfrage' : formatCents(plan.monthlyCents) + ' / Monat'}</span>
            <span className="block font-normal">{plan.code === 'enterprise' ? 'Standorte nach Vereinbarung' : 'Standorte: ' + plan.locationLimit}</span>
          </th>)}</tr></thead>
          <tbody>
            {([['profileLimit', 'Mitarbeitendenprofile'], ['emailLimit', 'E-Mails pro Abrechnungsmonat']] as const).map(([key, title]) =>
              <tr key={key} className="border-t"><th scope="row" className="py-2">{title}</th>
                {plans.map(({ code, name }) => <td key={code} className="p-2"><input type="number" min={1} max={key === 'profileLimit' ? 10000 : 10000000}
                  className={inputCls} value={draft[code][key] ?? ''} aria-label={title + ' · ' + name}
                  placeholder={code === 'enterprise' ? 'Vereinbarung' : 'Unbegrenzt'}
                  onChange={(event) => update(code, { ...draft[code], [key]: event.target.value === '' ? null : Number(event.target.value) })} /></td>)}</tr>)}
            {features.filter(({ label, section }) => (label + ' ' + section).toLowerCase().includes(search.trim().toLowerCase())).map((feature) =>
              <tr key={feature.id} className="border-t"><th scope="row" className="py-2">{feature.label}
                <span className="block font-normal text-muted-foreground">{feature.section}</span></th>
                {plans.map(({ code, name }) => {
                  const value = draft[code];
                  const on = value.enabled.includes(feature.id);
                  const published = state.data.published[code].enabled.includes(feature.id);
                  return <td key={code} className="p-2"><label className="flex items-center gap-2">
                    <input type="checkbox" checked={on} disabled={feature.required} aria-label={feature.label + ' · ' + name}
                      onChange={() => update(code, { ...value, enabled: on ? value.enabled.filter((id) => id !== feature.id) : [...value.enabled, feature.id] })} />
                    {feature.required ? 'Fest' : published === on ? on ? 'An' : 'Aus' : on ? 'Aus → An' : 'An → Aus'}
                  </label></td>;
                })}</tr>)}
          </tbody>
        </table>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <PrimaryButton type="button" testId="save-tariff-draft" disabled={!edit || busy} onClick={() => save.mutate()}>Entwurf speichern</PrimaryButton>
        {edit && <button type="button" className="underline" disabled={busy} onClick={() => { setEdit(undefined); save.reset(); }}>Änderungen verwerfen</button>}
      </div>
      <FormStatus error={save.error ? errorText(save.error) : null} success={save.isSuccess && !edit ? 'Entwurf gespeichert.' : null} />
    </>}
    {view === 'impact' && <div className="space-y-3">
      {edit ? <p>Speichere zuerst deine Änderungen im Entwurf.</p> : !state.data.draft ? <p>Kein gespeicherter Entwurf vorhanden.</p>
        : impact.isPending ? <p role="status">Auswirkungen werden berechnet …</p> : impact.data && <>
          <h3 className="font-semibold">Änderungen je Tarif</h3>
          {!impact.data.changes.length && <p>Der Entwurf entspricht dem veröffentlichten Stand.</p>}
          <ul className="space-y-1">{impact.data.changes.map((item) => <li key={item.code + item.label}>{names[item.code]} · {item.label} · {item.before} → {item.after}</li>)}</ul>
          {impact.data.issues.map((issue) => <p role="alert" key={issue.code + issue.feature}>{names[issue.code]} · {issue.feature} benötigt {issue.dependency}.</p>)}
          <h3 className="font-semibold">Bestehende Betriebe</h3>
          <p>Gespeicherte Geschäftsdaten bleiben erhalten. Die Liste zeigt den Tarif und die wirksamen Änderungen für den Betrieb.</p>
          <ul className="space-y-1">{impact.data.businesses.map((item) => {
            const changes = impact.data!.changes.filter(({ code }) => code === item.code);
            return <li key={item.id}><details className="rounded border p-2">
              <summary>{item.name} · {item.code ? names[item.code] : 'Ohne Tarif'}{item.demo && ' · Demo'} · {changes.length} Katalogänderungen</summary>
              {item.pendingPayment && <p>Erstzahlung steht aus.</p>}
              {item.demoEnds && new Date(item.demoEnds) > new Date() && <p>Demo-Freigabe bis {new Date(item.demoEnds).toLocaleDateString('de-DE')}.</p>}
              {!changes.length && <p>Keine Katalogänderungen für diesen Tarif.</p>}
              {changes.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm">{changes.map((change) => {
                const access = item.access[change.id];
                const next = item.nextAccess[change.id];
                return <li key={change.id}>{change.label} · Katalog {change.before} → {change.after}
                  {access && (' · Betriebszugriff ' + (access === next ? 'bleibt ' : 'wird ') + ({ included: 'freigeschaltet', legacy: 'durch Bestandsschutz freigeschaltet', upgrade: 'gesperrt' }[next] ?? 'unverändert'))}
                </li>;
              })}</ul>}
            </details></li>;
          })}</ul>
          {after && <button type="button" className="mr-3 underline" onClick={() => { setAfter(''); setConfirmation(undefined); }}>Erste Seite</button>}
          {impact.data.nextCursor && <button type="button" className="underline" onClick={() => { setAfter(impact.data.nextCursor!); setConfirmation(undefined); }}>Weitere Betriebe</button>}
          {isOwner && !!impact.data.changes.length && !impact.data.issues.length && <div className="space-y-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={confirmation === impact.data.revision}
              onChange={(e) => setConfirmation(e.target.checked ? impact.data!.revision : undefined)} />Ich habe die Auswirkungen auf die Betriebsrechte geprüft und bestätige die Veröffentlichung.</label>
            <PrimaryButton type="button" testId="publish-tariff-catalog" disabled={confirmation !== impact.data.revision || busy}
              onClick={() => publish.mutate(impact.data!.revision)}>Tarifkatalog veröffentlichen</PrimaryButton>
          </div>}
        </>}
      <FormStatus error={impact.error || publish.error ? errorText(impact.error ?? publish.error) : null}
        success={publish.isSuccess ? 'Tarifkatalog veröffentlicht.' : null} />
    </div>}
    {view === 'audit' && <>
      {audit.isPending && <p role="status">Tarif-Auditverlauf wird geladen …</p>}
      <FormStatus error={audit.error ? errorText(audit.error) : null} />
      {audit.data?.rows.length === 0 && <p>Noch keine Tarifänderungen.</p>}
      <ul className="space-y-2">{audit.data?.rows.map(({ event, actor }) => <li key={event.revision} className="border-b pb-2">
        <details><summary>Version {event.revision} · {event.action === 'published' ? 'Veröffentlicht' : 'Entwurf gespeichert'} · {actor} · {new Date(event.createdAt).toLocaleString('de-DE')}</summary>
          {plans.map(({ code, name }) => {
            const previous = event.beforeConfig[code];
            const current = event.afterConfig[code];
            const flags = features.filter(({ id }) => previous.enabled.includes(id) !== current.enabled.includes(id));
            return <div key={code} className="mt-2">
              {(flags.length > 0 || previous.profileLimit !== current.profileLimit || previous.emailLimit !== current.emailLimit) && <strong>{name}</strong>}
              {flags.map(({ id, label }) => <p key={id}>{label} · {current.enabled.includes(id) ? 'Aus → An' : 'An → Aus'}</p>)}
              {previous.profileLimit !== current.profileLimit && <p>Profile · {previous.profileLimit ?? '–'} → {current.profileLimit ?? '–'}</p>}
              {previous.emailLimit !== current.emailLimit && <p>E-Mails · {previous.emailLimit ?? '–'} → {current.emailLimit ?? '–'}</p>}
            </div>;
          })}
        </details>
      </li>)}</ul>
      {before && <button type="button" className="mr-3 underline" onClick={() => setBefore(undefined)}>Neueste Einträge</button>}
      {audit.data?.nextCursor && <button type="button" className="underline" onClick={() => setBefore(audit.data.nextCursor!)}>Ältere Einträge</button>}
    </>}
  </Panel>;
}
