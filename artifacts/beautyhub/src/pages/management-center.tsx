import { SubscriptionInvoiceArchive } from '@/components/subscription-invoice-archive';
import { OperationsErasure } from '@/components/account-erasure';
import { OperationsTariffs } from '@/components/operations-tariffs';
import { BrandLogo } from '@/components/brand-logo';
import SupportPage from '@/pages/support';
import { OperationsBusinesses } from '@/components/operations-businesses';
import PlatformHomepageGallery from '@/pages/platform-homepage-gallery';
import { ApplicationQueue } from '@/pages/platform-business-applications';
import { useState, type FormEvent } from 'react';
import { SignIn, useAuth, useClerk, useUser } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { basePath } from '@/lib/auth';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';

const api = '/api/ops';
const labels = { onboarding: 'Betriebsbetreuung', billing: 'Abrechnung', support: 'Support' } as const;
type Role = keyof typeof labels;
type Staff = { id: string; displayName: string; isOwner: boolean; active: boolean; roles: Role[] };
type Audit = { id: string; actorId: string; targetId: string; action: keyof typeof auditLabels; roles: Role[]; active: boolean; createdAt: string };
const auditLabels = { owner_bootstrapped: 'Plattform-Owner eingerichtet', staff_added: 'Internes Konto freigeschaltet', staff_access_changed: 'Teamrechte geändert' };
const dates = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' });

export default function ManagementCenter() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const clerk = useClerk();
  const { user } = useUser();
  const session = useQuery({ queryKey: [api, 'session', userId], enabled: !!isSignedIn, retry: false,
    queryFn: ({ signal }) => getBookingData<Staff>(api + '/session', signal) });
  return <div className="min-h-dvh bg-background text-foreground">
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Link href="/ops" className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
          <BrandLogo className="w-28" />
          <span>Management Center</span>
        </Link>
        {isSignedIn && <button type="button" className="underline" onClick={() => void clerk.signOut({ redirectUrl: basePath + '/ops' })}>Abmelden</button>}
      </div>
    </header>
    <main className="mx-auto max-w-6xl space-y-5 px-5 py-8">
      {!isLoaded || isSignedIn && session.isPending ? <p role="status">Interner Zugang wird geprüft …</p>
        : !isSignedIn ? <div className="mx-auto max-w-md space-y-4">
          <h1 className="font-display text-3xl">Interne Anmeldung</h1>
          <SignIn routing="path" path={basePath + '/ops'} forceRedirectUrl={basePath + '/ops'} withSignUp={false} />
        </div>
        : session.data ? <Dashboard staff={session.data} />
        : <div role="alert" className="rounded-xl border p-4"><h1 className="font-display text-2xl">Interner Zugang nicht verfügbar</h1>
          <p>{errorText(session.error)}</p>
          {user?.primaryEmailAddress?.emailAddress && <p>Angemeldet als {user.primaryEmailAddress.emailAddress}</p>}
          {userId && <details className="mt-2 text-sm"><summary>Konto-ID anzeigen</summary><code>{userId}</code></details>}
          <button type="button" className="mt-2 underline" onClick={() => void clerk.signOut({ redirectUrl: basePath + '/ops' })}>
            Mit einem anderen Konto anmelden
          </button></div>}
    </main>
  </div>;
}

function Dashboard({ staff }: { staff: Staff }) {
  const [tab, setTab] = useState<'team' | 'audit' | 'applications' | 'businesses' | 'support' | 'tariffs' | 'erasure' | 'banner'>(staff.isOwner ? 'team' : staff.roles.includes('onboarding') ? 'applications' : staff.roles.includes('support') ? 'support' : 'businesses');
  const canReview = staff.isOwner || staff.roles.includes('onboarding');
  const canExport = staff.isOwner || staff.roles.includes('billing');
  const canSupport = staff.isOwner || staff.roles.includes('support');
  return <>
    <h1 className="font-display text-3xl">{staff.displayName}</h1>
    <p>{staff.isOwner ? 'Plattform-Owner' : staff.roles.map((role) => labels[role]).join(' · ') || 'Keine Fachrolle zugewiesen'}</p>
    {(canReview || canExport || canSupport) && <>
      <nav className="flex flex-wrap gap-3" aria-label="Interne Verwaltung">
        {canReview && <button type="button" aria-pressed={tab === 'applications'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('applications')}>Betriebsanträge</button>}
        {(canReview || canExport) && <button type="button" aria-pressed={tab === 'businesses'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('businesses')}>Betriebe und Abrechnung</button>}
        {canExport && <button type="button" aria-pressed={tab === 'tariffs'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('tariffs')}>Tarife und Funktionsrechte</button>}
        {canSupport && <button type="button" aria-pressed={tab === 'support'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('support')}>Support</button>}
        {staff.isOwner && <button type="button" aria-pressed={tab === 'banner'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('banner')}>Startseitenbanner</button>}
        {staff.isOwner && <><button type="button" aria-pressed={tab === 'erasure'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('erasure')}>Stilllegungen und Löschfeedback</button><button type="button" aria-pressed={tab === 'team'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('team')}>Team</button>
        <button type="button" aria-pressed={tab === 'audit'} className="rounded-full border px-4 py-2 aria-pressed:bg-secondary" onClick={() => setTab('audit')}>Auditverlauf</button></>}
      </nav>
      {staff.isOwner && tab === 'banner' && <PlatformHomepageGallery internal />}
      {staff.isOwner && tab === 'erasure' && <OperationsErasure />}
      {tab === 'applications' && canReview && <ApplicationQueue internal />}
      {tab === 'tariffs' && canExport && <OperationsTariffs isOwner={staff.isOwner} />}
      {tab === 'support' && canSupport && <SupportPage internalStaffId={staff.id} />}
      {tab === 'businesses' && (canReview || canExport) && <><OperationsBusinesses canGrant={canReview} canExport={canExport} />{canExport && <SubscriptionInvoiceArchive />}</>}
      {staff.isOwner && (tab === 'team' ? <Team /> : tab === 'audit' && <AuditTrail />)}
    </>}
  </>;
}

function rolesFrom(form: FormData) {
  return form.getAll('roles') as Role[];
}

function RoleFields({ selected = [] }: { selected?: Role[] }) {
  return <fieldset className="flex flex-wrap gap-3">
    <legend className="mb-2 text-sm font-medium">Fachrollen</legend>
    {(Object.keys(labels) as Role[]).map((role) => <label key={role} className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="roles" value={role} defaultChecked={selected.includes(role)} />{labels[role]}
    </label>)}
  </fieldset>;
}

function Team() {
  const cache = useQueryClient();
  const [after, setAfter] = useState('');
  const query = useQuery({ queryKey: [api, 'team', after],
    queryFn: ({ signal }) => getBookingData<{ rows: Staff[]; nextCursor: string | null }>(api + '/team' + (after ? '?after=' + after : ''), signal) });
  const add = useMutation({
    mutationFn: (form: FormData) => sendBookingData(api + '/team', { providerId: form.get('providerId'), roles: rolesFrom(form) }),
    onSuccess: async () => { setAfter(''); await cache.invalidateQueries({ queryKey: [api, 'team'] }); },
  });
  function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    add.mutate(new FormData(event.currentTarget));
  }
  return <Panel title="Internes Team">
    <form className="mb-6 space-y-3" onSubmit={addMember}>
      <label className="grid gap-1 text-sm">Clerk-ID eines separaten, verifizierten Kontos
        <input name="providerId" className={inputCls} placeholder="user_…" maxLength={125} required />
      </label>
      <RoleFields />
      <PrimaryButton testId="ops-add-staff" pending={add.isPending}>Internen Zugang freischalten</PrimaryButton>
      <FormStatus error={add.error ? errorText(add.error) : null} success={add.data ? 'Internes Konto freigeschaltet.' : null} />
    </form>
    {query.isPending && <p role="status">Team wird geladen …</p>}
    <FormStatus error={query.error ? errorText(query.error) : null} />
    <ul className="space-y-3">
      {query.data?.rows.map((member) => <li key={member.id} className="space-y-2 rounded-xl border p-3">
        <p className="font-semibold">{member.displayName}{member.isOwner && ' · Plattform-Owner'}</p>
        {!member.isOwner && <TeamMember key={member.roles.join() + member.active} member={member} />}
      </li>)}
    </ul>
    <div className="mt-3 flex gap-3">
      {after && <button type="button" className="underline" onClick={() => setAfter('')}>Erste Teamseite</button>}
      {query.data?.nextCursor && <button type="button" className="underline" onClick={() => setAfter(query.data.nextCursor!)}>Weitere Teammitglieder</button>}
    </div>
  </Panel>;
}

function TeamMember({ member }: { member: Staff }) {
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: (form: FormData) => sendBookingData(api + '/team/' + member.id, { roles: rolesFrom(form), active: form.has('active') }, 'PUT'),
    onSuccess: () => cache.invalidateQueries({ queryKey: [api, 'team'] }),
  });
  return <form className="space-y-3" onSubmit={(event) => {
    event.preventDefault(); save.mutate(new FormData(event.currentTarget));
  }}>
    <RoleFields selected={member.roles} />
    <label className="flex items-center gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={member.active} />Interner Zugang aktiv</label>
    <PrimaryButton testId={'ops-save-' + member.id} pending={save.isPending}>Zugriff speichern</PrimaryButton>
    <FormStatus error={save.error ? errorText(save.error) : null} />
  </form>;
}

function AuditTrail() {
  const [cursor, setCursor] = useState<string>();
  const query = useQuery({ queryKey: [api, 'audit', cursor],
    queryFn: ({ signal }) => getBookingData<{ rows: Audit[]; nextCursor: typeof cursor }>(
      api + '/audit' + (cursor ? '?after=' + cursor : ''), signal),
  });
  return <Panel title="Auditverlauf">
    {query.isPending && <p role="status">Auditverlauf wird geladen …</p>}
    <FormStatus error={query.error ? errorText(query.error) : null} />
    <ul className="space-y-3">
      {query.data?.rows.map((event) => <li key={event.id} className="rounded-xl border p-3 text-sm">
        <p className="font-semibold">{auditLabels[event.action]} · {dates.format(new Date(event.createdAt))}</p>
        <p className="break-all">Ausgeführt von {event.actorId}</p>
        <p className="break-all">Internes Konto {event.targetId}</p>
        <p>{event.active ? 'Aktiv' : 'Deaktiviert'} · {event.roles.map((role) => labels[role]).join(', ') || 'Keine Fachrollen'}</p>
      </li>)}
    </ul>
    <div className="mt-3 flex gap-3">
      {cursor && <button type="button" className="underline" onClick={() => setCursor(undefined)}>Neueste Einträge</button>}
      {query.data?.nextCursor && <button type="button" className="underline" onClick={() => setCursor(query.data.nextCursor)}>Ältere Einträge</button>}
    </div>
  </Panel>;
}

