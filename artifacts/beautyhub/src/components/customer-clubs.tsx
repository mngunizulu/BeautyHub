import { BadgeMotif, BadgeMotifPicker } from '@/components/badge-motifs';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import { useLanguage } from '@/lib/language';
import { ClubPassSettings, type ClubPassOffer } from '@/components/club-pass-settings';
import { formatCents } from '@/lib/format';
import { publicProfileSettingsPath } from '@/components/customer-public-profile-settings';

type Club = { id: string; name: string; description: string; badgeLabel: string | null; motif: number; durationDays: number | null; passOffer: ClubPassOffer | null };
type Member = { id: string; name: string; state: 'invited' | 'active' | 'ended' | 'left' | 'expired' };
type Customer = { id: string; name: string; email: string };
const memberState = { invited: 'Eingeladen', active: 'Aktiv', ended: 'Beendet', left: 'Ausgetreten', expired: 'Abgelaufen' };
const myClubs = '/api/me/clubs';

export function CustomerClubSettings({ organizationId, owner }: { organizationId: string; owner: boolean }) {
  const path = '/api/organizations/' + organizationId + '/customer-clubs';
  const client = useQueryClient();
  const [picked, setPicked] = useState('');
  const [motif, setMotif] = useState(2);
  const clubs = useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<Club[]>(path, signal) });
  const create = useMutation({
    mutationFn: (data: FormData) => sendBookingData<Club>(path, {
      motif, name: data.get('name'), description: data.get('description'), badgeLabel: data.get('badgeLabel') || null,
      durationDays: data.get('durationDays') ? Number(data.get('durationDays')) : null,
    }),
    onSuccess: async (club) => { setPicked(club.id); await client.invalidateQueries({ queryKey: [path] }); },
  });
  const active = clubs.data?.find(({ id }) => id === picked);
  return <Panel title="Kundenclubs" className="mobile-workflow-panel">
    <form className="space-y-3" onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      create.mutate(new FormData(form), { onSuccess: () => { form.reset(); setMotif(2); } });
    }}>
      <h3 className="font-semibold">Club anlegen</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Clubname<input required name="name" minLength={2} maxLength={80} className={inputCls} /></label>
        <label className="grid gap-1 text-sm">Badge-Name (optional)<input name="badgeLabel" maxLength={60} className={inputCls} /></label>
        <BadgeMotifPicker label="Motiv für das Club-Badge" value={motif} onChange={setMotif} />
        <label className="grid gap-1 text-sm">Laufzeit ab Annahme in Tagen (optional)<input name="durationDays" type="number" min={1} max={3650} className={inputCls} /></label>
        <label className="grid gap-1 text-sm">Beschreibung (optional)<textarea name="description" maxLength={500} className={inputCls} /></label>
      </div>
      <PrimaryButton testId="create-customer-club" pending={create.isPending}>Club anlegen</PrimaryButton>
      <FormStatus error={create.error || clubs.error ? errorText(create.error ?? clubs.error) : null} />
    </form>
    {!!clubs.data?.length && <label className="mt-5 grid min-w-0 grid-cols-1 gap-1 text-sm">Club verwalten
      <select className={inputCls} value={picked} onChange={(event) => setPicked(event.target.value)}>
        <option value="">Club auswählen</option>
        {clubs.data.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {active && <>
      {owner && <ClubPassSettings key={active.id} organizationId={organizationId} club={active} clubKey={path} />}
      <ClubMembers key={active.id} club={active} endpoint={path + '/' + active.id + '/members'} organizationId={organizationId} />
    </>}
  </Panel>;
}

function ClubMembers({ club, endpoint, organizationId }: { club: Club; endpoint: string; organizationId: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const [picked, setPicked] = useState('');
  const [offset, setOffset] = useState(0);
  const [memberOffset, setMemberOffset] = useState(0);
  const customers = useQuery({
    queryKey: ['club-invite-candidates', organizationId, applied, offset],
    queryFn: ({ signal }) => getBookingData<{ customers: Customer[]; hasMore: boolean }>(
      '/api/organizations/' + organizationId + '/customer-badges?' + new URLSearchParams({ search: applied, offset: String(offset) }), signal),
  });
  const members = useQuery({ queryKey: [endpoint, memberOffset],
    queryFn: ({ signal }) => getBookingData<{ rows: Member[]; hasMore: boolean }>(endpoint + '?offset=' + memberOffset, signal) });
  const change = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'invite' | 'end' }) => sendBookingData(endpoint + '/' + id, { action }, 'PUT'),
    onSuccess: async () => { setPicked(''); await client.invalidateQueries({ queryKey: [endpoint] }); },
  });
  return <section className="mt-4 min-w-0 space-y-3 border-t pt-4 [overflow-wrap:anywhere]" aria-label="Club-Mitglieder">
    <h3 className="font-semibold">{club.name}</h3>
    {club.badgeLabel && <p className="flex items-center gap-2 text-sm"><BadgeMotif motif={club.motif} />{club.badgeLabel}</p>}
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault(); setApplied(search.trim()); setOffset(0); setPicked('');
    }}>
      <label className="grid gap-1 text-sm">Kundensuche für Clubs
        <input className={inputCls} value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <PrimaryButton testId="search-club-customers" variant="ghost">Suchen</PrimaryButton>
    </form>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Kund:in einladen
        <select className={inputCls} value={picked} onChange={(event) => setPicked(event.target.value)}>
          <option value="">Konto auswählen</option>
          {customers.data?.customers.map(({ id, name, email }) => <option key={id} value={id}>{name || email}{name && email ? ' · ' + email : ''}</option>)}
        </select>
      </label>
      <PrimaryButton type="button" testId="invite-club-customer" pending={change.isPending} disabled={!picked}
        onClick={() => change.mutate({ id: picked, action: 'invite' })}>Einladung senden</PrimaryButton>
    </div>
    <Pager offset={offset} more={customers.data?.hasMore} move={(next) => { setPicked(''); setOffset(next); }} />
    <ul className="divide-y">
      {members.data?.rows.map(({ id, name, state }) => <li key={id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
        <span>{name} · {memberState[state]}</span>
        {(state === 'invited' || state === 'active') && <button type="button" className="underline" disabled={change.isPending}
          onClick={() => change.mutate({ id, action: 'end' })}>{state === 'active' ? 'Mitgliedschaft beenden' : 'Einladung zurückziehen'}</button>}
      </li>)}
    </ul>
    <Pager offset={memberOffset} more={members.data?.hasMore} move={setMemberOffset} />
    <FormStatus error={change.error || customers.error || members.error ? errorText(change.error ?? customers.error ?? members.error) : null}
      success={change.isSuccess ? change.variables?.action === 'invite' ? 'Einladung im Kundenkonto hinterlegt.' : 'Clubstatus aktualisiert.' : null} />
  </section>;
}

function Pager({ offset, more, move }: { offset: number; more?: boolean; move: (next: number) => void }) {
  const { t } = useLanguage();
  return <div className="flex gap-4 text-sm">
    {offset > 0 && <button type="button" className="underline" onClick={() => move(offset - 20)}>{t('Zurück', 'Back')}</button>}
    {more && <button type="button" className="underline" onClick={() => move(offset + 20)}>{t('Weiter', 'Next')}</button>}
  </div>;
}

export function MyClubMemberships() {
  const { t, language } = useLanguage();
  const client = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [callback] = useState(() => {
    const params = new URLSearchParams(location.search);
    return { payment: params.get('club_pass'), session: params.get('club_session') };
  });
  const refresh = () => Promise.all([
    client.invalidateQueries({ queryKey: [myClubs] }),
    client.invalidateQueries({ queryKey: ['/api/me/badges'] }),
    client.invalidateQueries({ queryKey: [publicProfileSettingsPath] }),
  ]);
  const complete = useQuery({
    queryKey: ['club-pass-completion', callback.payment, callback.session],
    enabled: !!callback.payment && !!callback.session, retry: false,
    queryFn: () => sendBookingData<{ state: string }>('/api/me/club-passes/' + callback.payment + '/complete', { session: callback.session }),
  });
  useEffect(() => {
    if (!complete.data) return;
    const url = new URL(location.href);
    url.searchParams.delete('club_pass'); url.searchParams.delete('club_session');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    void client.invalidateQueries({ queryKey: [myClubs] });
    void client.invalidateQueries({ queryKey: ['/api/me/badges'] });
    void client.invalidateQueries({ queryKey: [publicProfileSettingsPath] });
  }, [complete.data, client]);
  const checkout = useMutation({
    mutationFn: ({ id, offer }: { id: string; offer: ClubPassOffer }) =>
      sendBookingData<{ url: string }>('/api/me/club-passes/' + id + '/checkout', { expectedCents: offer.cents, expectedDays: offer.days }),
    onSuccess: ({ url }) => location.assign(url),
  });
  const checkPayment = useMutation({
    mutationFn: (id: string) => sendBookingData<{ state: string }>('/api/me/club-passes/' + id + '/complete'),
    onSuccess: refresh,
  });
  const query = useQuery({ queryKey: [myClubs, offset], queryFn: ({ signal }) =>
    getBookingData<{ rows: (Club & { businessName: string; state: 'invited' | 'active'; expiresAt: string | null; paymentState: string | null; receiptId: string | null })[]; hasMore: boolean }>(
      myClubs + '?offset=' + offset, signal) });
  const change = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'accept' | 'leave' }) => sendBookingData(myClubs + '/' + id, { action }, 'PUT'),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: [myClubs] }),
      client.invalidateQueries({ queryKey: ['/api/me/badges'] }),
      client.invalidateQueries({ queryKey: [publicProfileSettingsPath] }),
    ]),
  });
  return <Panel title={t('Club-Mitgliedschaften', 'Club memberships')}>
    {(complete.data?.state === 'paid' || checkPayment.data?.state === 'paid') && <p role="status">{t('Club-Pass bezahlt und aktiviert.', 'Club pass paid and activated.')}</p>}
    {query.isPending && <p role="status">{t('Mitgliedschaften werden geladen …', 'Loading memberships…')}</p>}
    {query.data?.rows.length === 0 && <p>{t('Du hast keine aktiven Club-Mitgliedschaften oder offenen Einladungen.', 'You have no active club memberships or pending invitations.')}</p>}
    <ul className="space-y-3">
      {query.data?.rows.map((club) => <li key={club.id} className="space-y-2 rounded-xl border p-3">
        <h3 className="font-semibold">{club.name}</h3>
        <p className="text-sm">{club.businessName} · {club.state === 'active' ? t('Aktiv', 'Active') : t('Einladung', 'Invitation')}</p>
        {club.description && <p className="text-sm">{club.description}</p>}
        {club.badgeLabel && <p className="text-sm">Badge · {club.badgeLabel}</p>}
        {club.expiresAt && <p className="text-sm">{t('Gültig bis', 'Valid until')} {new Date(club.expiresAt).toLocaleDateString()}</p>}
        {club.passOffer && <div className="space-y-1 text-sm">
          <p><strong>{formatCents(club.passOffer.cents, language)} · {club.passOffer.days} {t('Tage ab Zahlung', 'days after payment')}</strong></p>
          <p>{t('Einmalige Kartenzahlung. Der Pass endet automatisch.', 'One-time card payment. The pass expires automatically.')}</p>
          <p>{club.passOffer.benefits}</p>
          <p>{t('Vertragspartner', 'Contracting party')} · {club.passOffer.sellerName} · {club.passOffer.sellerAddress}</p>
          <a className="underline" href={'mailto:' + club.passOffer.sellerEmail}>{club.passOffer.sellerEmail}</a>
          {club.paymentState === 'review' && <p>{t('Die Zahlung wird geprüft. Bitte kontaktiere den Betrieb.', 'Payment is under review. Contact the business.')}</p>}
          {club.paymentState === 'expired' && <p>{t('Der Zahlungslink ist abgelaufen. Bitte fordere eine neue Einladung an.', 'The payment link expired. Ask the business for a new invitation.')}</p>}
        </div>}
        {club.state === 'invited' && !club.passOffer && club.durationDays && <p className="text-sm">{club.durationDays} {t('Tage ab Annahme', 'days after accepting')}</p>}
        <div className="flex flex-wrap gap-3">
          {club.state === 'invited' && club.passOffer && (!club.paymentState || club.paymentState === 'pending') &&
            <PrimaryButton type="button" testId={'buy-club-pass-' + club.id} pending={checkout.isPending}
              onClick={() => checkout.mutate({ id: club.id, offer: club.passOffer! })}>
              {club.paymentState === 'pending' ? t('Kartenzahlung fortsetzen', 'Continue card payment') : t('Zahlungspflichtig bestellen', 'Order with obligation to pay')}
            </PrimaryButton>}
          {club.state === 'invited' && club.receiptId && club.paymentState === 'pending' &&
            <button type="button" className="underline" disabled={checkPayment.isPending} onClick={() => checkPayment.mutate(club.receiptId!)}>
              {t('Zahlungsstatus prüfen', 'Check payment status')}
            </button>}
          {club.state === 'invited' && !club.passOffer && <PrimaryButton type="button" testId={'accept-club-' + club.id} disabled={change.isPending}
            onClick={() => change.mutate({ id: club.id, action: 'accept' })}>{t('Einladung annehmen', 'Accept invitation')}</PrimaryButton>}
          {(!club.passOffer || club.state === 'invited' && (!club.paymentState || club.paymentState === 'expired')) && <button type="button" className="underline" disabled={change.isPending} onClick={() => {
            if (club.state === 'invited' || window.confirm(t('Möchtest du aus dem Club austreten?', 'Leave this club?')))
              change.mutate({ id: club.id, action: 'leave' });
          }}>{club.state === 'active' ? t('Austreten', 'Leave club') : t('Einladung ablehnen', 'Decline invitation')}</button>}
        </div>
      </li>)}
    </ul>
    <Pager offset={offset} more={query.data?.hasMore} move={setOffset} />
    <FormStatus error={change.error || query.error || checkout.error || complete.error || checkPayment.error ? errorText(change.error ?? query.error ?? checkout.error ?? complete.error ?? checkPayment.error) : null} />
  </Panel>;
}
