import { Link } from "wouter";
import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import { CompanyTrialPreview } from '@/components/company-trial-preview';

type Business = { id: string; name: string; verifiedAt: string | null; suspendedAt: string | null; locationCount: number; planCode?: string | null; periodEndsAt?: string | null; keepsLegacyFeatures?: boolean };
type Action = 'verify' | 'unverify' | 'suspend' | 'reactivate';
const actions = { verify: 'Verifizieren', unverify: 'Verifizierung entfernen', suspend: 'Sperren', reactivate: 'Reaktivieren' };
const path = '/api/admin/businesses';

export default function PlatformBusinesses() {
  const [draft, setDraft] = useState('');
  const [showTrialPreview, setShowTrialPreview] = useState(false);
  const [criteria, setCriteria] = useState({ search: '', offset: 0 });
  const [selection, setSelection] = useState<{ id: string; action: Action }>();
  const query = useQuery({
    queryKey: [path, criteria],
    queryFn: ({ signal }) => getBookingData<{ businesses: Business[]; hasMore: boolean }>(
      path + '?' + new URLSearchParams({ search: criteria.search, offset: String(criteria.offset) }), signal),
  });
  const save = useMutation({
    mutationFn: ({ id, action }: NonNullable<typeof selection>) => sendBookingData(path + '/' + id, { action }, 'PUT'),
    onSuccess: async () => { await query.refetch(); setSelection(undefined); },
  });
  const select = (id: string, action: Action) => { save.reset(); setSelection({ id, action }); };
  return <div className="mx-auto max-w-3xl space-y-4 px-5 py-10">
    <Link href="/admin/betriebsantraege" className="inline-block underline">Betriebsanträge</Link>
    <h1 className="market-page-heading font-display text-4xl">Betriebe verwalten</h1>
    <button type="button" className="underline" aria-expanded={showTrialPreview} onClick={() => setShowTrialPreview(!showTrialPreview)}>
      {showTrialPreview ? 'Trial-Vorschau schließen' : 'Trial-Vorschau öffnen'}
    </button>
    {showTrialPreview && <CompanyTrialPreview />}
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      setSelection(undefined);
      setCriteria({ search: draft.trim(), offset: 0 });
    }}>
      <Field id="business-search" label="Betriebsname"><input id="business-search" className={inputCls}
        value={draft} maxLength={120} onChange={(event) => setDraft(event.target.value)} /></Field>
      <PrimaryButton testId="search-platform-business" disabled={save.isPending}>Suchen</PrimaryButton>
    </form>
    {query.isPending && <p role="status">Betriebe werden geladen …</p>}
    <FormStatus error={query.error || save.error ? errorText(query.error ?? save.error) : null} />
    {query.data?.businesses.length === 0 && <p>Keine passenden Betriebe gefunden.</p>}
    {query.data?.businesses.map((business) => <Panel key={business.id} title={business.name}>
      <p>{business.locationCount} Standorte · {business.verifiedAt ? 'Verifiziert' : 'Unverifiziert'} · {business.suspendedAt ? 'Gesperrt' : 'Aktiv'}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[business.verifiedAt ? 'unverify' : 'verify', business.suspendedAt ? 'reactivate' : 'suspend'].map((value) => {
          const action = value as Action;
          return <PrimaryButton key={action} type="button" testId={action + '-business-' + business.id} variant="ghost"
            disabled={save.isPending} onClick={() => select(business.id, action)}>{actions[action]}</PrimaryButton>;
        })}
      </div>
      {selection?.id === business.id && <div className="mt-3 space-y-2 rounded-xl border p-3">
        <p>{actions[selection.action]} für {business.name} bestätigen.</p>
        {selection.action === 'suspend' && <p>Öffentliche Profile, Online-Buchungen und Paketangebote werden gesperrt.</p>}
        <div className="flex flex-wrap gap-3">
          <PrimaryButton type="button" testId="confirm-platform-business" pending={save.isPending}
            onClick={() => save.mutate(selection)}>Bestätigen</PrimaryButton>
          <button type="button" disabled={save.isPending} className="underline"
            onClick={() => { setSelection(undefined); save.reset(); }}>Abbrechen</button>
        </div>
      </div>}
      <PlanGrant business={business} refresh={query.refetch} />
    </Panel>)}
    <div className="flex gap-3">
      {criteria.offset > 0 && <button type="button" className="underline" disabled={save.isPending}
        onClick={() => { setSelection(undefined); setCriteria({ ...criteria, offset: criteria.offset - 20 }); }}>Zurück</button>}
      {query.data?.hasMore && <button type="button" className="underline" disabled={save.isPending}
        onClick={() => { setSelection(undefined); setCriteria({ ...criteria, offset: criteria.offset + 20 }); }}>Weitere Betriebe</button>}
    </div>
  </div>;
}

function PlanGrant({ business, refresh }: { business: Business; refresh: () => Promise<unknown> }) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const grant = useMutation({
    mutationFn: (terms: { planCode: string; days: number; applyPlanRules: boolean }) =>
      sendBookingData(`${path}/${business.id}/plan-grants/${requestId}`, terms, 'PUT'),
    onSuccess: async () => { await refresh(); setRequestId(crypto.randomUUID()); },
  });
  return <details className="mt-4">
    <summary className="cursor-pointer">Tarif freischalten</summary>
    {business.planCode && <p className="mt-2 text-sm">Hinterlegter Tarif {business.planCode}
      {business.periodEndsAt && ' · bis ' + new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin' }).format(new Date(business.periodEndsAt))}
    </p>}
    <form className="mt-2 flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      grant.mutate({ planCode: String(data.get('plan')), days: Number(data.get('days')), applyPlanRules: data.has('applyPlanRules') });
    }}>
      <label className="grid gap-1">Tarif<select name="plan" className={inputCls}>
        <option value="starter">Starter</option><option value="professional">Business</option><option value="business_pro">Business Pro</option><option value="enterprise">Enterprise</option>
      </select></label>
      <label className="grid gap-1">Laufzeit in Tagen<input name="days" type="number" min={1} max={365} defaultValue={30} required className={inputCls} /></label>
      {business.keepsLegacyFeatures && <label className="flex items-start gap-2 text-sm sm:basis-full">
        <input type="checkbox" name="applyPlanRules" className="mt-1" />
        Neue Tarifregeln für diesen Betrieb anwenden. Funktionen außerhalb des gewählten Tarifs verlieren ihren Bestandsschutz.
      </label>}
      <PrimaryButton testId={'grant-plan-' + business.id} pending={grant.isPending} disabled={grant.isPending}>Ohne Zahlung freischalten</PrimaryButton>
    </form>
    <FormStatus error={grant.error ? errorText(grant.error) : null} success={grant.isSuccess ? 'Tarif freigeschaltet.' : null} />
  </details>;
}
