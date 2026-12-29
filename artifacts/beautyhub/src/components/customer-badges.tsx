import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { useLanguage } from '@/lib/language';

type Rule = { enabled: boolean; visits: number; months: number };
type Preview = { current: number; proposed: number; added: number; removed: number };
type Customer = { id: string; name: string; email: string; vip: boolean };
const myBadges = '/api/me/badges';

export function CustomerBadgeSettings({ organizationId }: { organizationId: string }) {
  const path = '/api/organizations/' + organizationId + '/customer-badges';
  const client = useQueryClient();
  const [draft, setDraft] = useState<Rule>();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState({ search: '', offset: 0 });
  const params = new URLSearchParams({ search: filter.search, offset: String(filter.offset) });
  const query = useQuery({
    queryKey: [path, filter], queryFn: ({ signal }) =>
      getBookingData<{ rule: Rule; customers: Customer[]; hasMore: boolean }>(path + '?' + params, signal),
  });
  const preview = useMutation({ mutationFn: (rule: Rule) => sendBookingData<Preview>(path + '/preview', rule) });
  const save = useMutation({
    mutationFn: (rule: Rule) => sendBookingData(path + '/rule', rule, 'PUT'),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [path] });
      setDraft(undefined); preview.reset();
    },
  });
  const vip = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => sendBookingData(path + '/vip/' + id, { enabled }, 'PUT'),
    onSuccess: () => client.invalidateQueries({ queryKey: [path] }),
  });
  const rule = draft ?? query.data?.rule;
  const valid = rule && Number.isInteger(rule.visits) && rule.visits >= 1 && rule.visits <= 100
    && Number.isInteger(rule.months) && rule.months >= 1 && rule.months <= 60;
  const update = (rule: Rule) => { setDraft(rule); preview.reset(); save.reset(); };
  return <Panel title="Kunden-Badges">
    {query.isPending && <p role="status">Kunden-Badges werden geladen …</p>}
    <FormStatus error={query.error ? errorText(query.error) : null} />
    {rule && <section className="space-y-3" aria-label="Stammkundenregel">
      <h3 className="font-semibold">Stammkund:in</h3>
      <p className="text-sm">Bookity zählt abgeschlossene Termine aus allen Standorten. Ein Termin zählt einmal, auch wenn er mehrere Leistungen enthält.</p>
      <fieldset className="flex flex-wrap gap-3" disabled={save.isPending}>
        <label className="flex items-center gap-2"><input type="checkbox" checked={rule.enabled}
          onChange={(event) => update({ ...rule, enabled: event.target.checked })} />Stammkundenregel aktivieren</label>
        <label className="grid gap-1 text-sm">Abgeschlossene Besuche
          <input type="number" min={1} max={100} className={inputCls} value={Number.isFinite(rule.visits) ? rule.visits : ''}
            onChange={(event) => update({ ...rule, visits: event.target.valueAsNumber })} />
        </label>
        <label className="grid gap-1 text-sm">Zeitraum in Monaten
          <input type="number" min={1} max={60} className={inputCls} value={Number.isFinite(rule.months) ? rule.months : ''}
            onChange={(event) => update({ ...rule, months: event.target.valueAsNumber })} />
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <PrimaryButton type="button" testId="preview-customer-badges" variant="ghost" pending={preview.isPending}
          disabled={!valid || save.isPending} onClick={() => preview.mutate(rule)}>Auswirkungen prüfen</PrimaryButton>
        <PrimaryButton type="button" testId="save-customer-badge-rule" pending={save.isPending}
          disabled={!valid || !draft || !preview.data || preview.isPending} onClick={() => save.mutate(rule)}>Regel speichern</PrimaryButton>
      </div>
      {preview.data && <dl className="grid grid-cols-2 gap-3 rounded-lg border p-3 text-sm sm:grid-cols-4">
        <div><dt>Aktuell</dt><dd>{preview.data.current}</dd></div>
        <div><dt>Nach Änderung</dt><dd>{preview.data.proposed}</dd></div>
        <div><dt>Erhalten das Badge</dt><dd>{preview.data.added}</dd></div>
        <div><dt>Verlieren das Badge</dt><dd>{preview.data.removed}</dd></div>
      </dl>}
      <FormStatus error={preview.error || save.error ? errorText(preview.error ?? save.error) : null}
        success={save.isSuccess ? 'Stammkundenregel gespeichert.' : null} />
    </section>}
    <section className="mt-6 space-y-3 border-t pt-4" aria-label="VIP-Vergabe">
      <h3 className="font-semibold">VIP manuell vergeben</h3>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setFilter({ search: search.trim(), offset: 0 }); }}>
        <label className="grid gap-1 text-sm">Kundenname
          <input className={inputCls} maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <PrimaryButton testId="search-badge-customers" variant="ghost">Suchen</PrimaryButton>
      </form>
      {query.data?.customers.length === 0 && <p>Keine passenden Kundenkonten.</p>}
      <ul className="divide-y">{query.data?.customers.map(({ id, name, email, vip: active }) => <li key={id}
        className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span><strong>{name || email}</strong>{email && name && <span className="block text-sm">{email}</span>}</span>
        <button type="button" className="underline" disabled={vip.isPending}
          onClick={() => vip.mutate({ id, enabled: !active })}>{active ? 'VIP entziehen' : 'VIP vergeben'}</button>
      </li>)}</ul>
      <div className="flex gap-4">
        {filter.offset > 0 && <button type="button" className="underline" onClick={() => setFilter({ ...filter, offset: filter.offset - 20 })}>Zurück</button>}
        {query.data?.hasMore && <button type="button" className="underline" onClick={() => setFilter({ ...filter, offset: filter.offset + 20 })}>Weiter</button>}
      </div>
      <FormStatus error={vip.error ? errorText(vip.error) : null} success={vip.isSuccess ? 'VIP-Status aktualisiert.' : null} />
    </section>
  </Panel>;
}

export function MyCustomerBadges() {
  const { t } = useLanguage();
  const badges = useQuery({
    queryKey: [myBadges], queryFn: ({ signal }) =>
      getBookingData<{ organizationId: string; name: string; kind: 'regular' | 'vip' | 'club'; clubId?: string; label?: string }[]>(myBadges, signal),
  });
  return <Panel title={t('Meine Badges', 'My badges')}>
    <p className="mb-3 text-sm text-muted-foreground">{t('Badges sind standardmäßig privat. Unter Öffentliches Profil kannst du einzelne Badges freigeben.', 'Badges are private by default. You can share individual badges under Public profile.')}</p>
    {badges.isPending && <p role="status">{t('Badges werden geladen …', 'Loading badges…')}</p>}
    {badges.isError && <button type="button" className="underline" onClick={() => badges.refetch()}>{t('Erneut laden', 'Reload')}</button>}
    {badges.data?.length === 0 && <p>{t('Du hast noch keine Badges.', 'You have no badges yet.')}</p>}
    {!!badges.data?.length && <ul className="flex flex-wrap gap-2">
      {badges.data.map(({ organizationId, name, kind, clubId, label }) => <li key={organizationId + kind + (clubId ?? "")}
        className="rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-sm">
        <strong>{kind === 'club' ? label : kind === 'vip' ? 'VIP' : t('Stammkund:in', 'Regular customer')}</strong> · {name}
      </li>)}
    </ul>}
  </Panel>;
}
