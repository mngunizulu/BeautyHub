import { CustomerPublicProfileSettings } from '@/components/customer-public-profile-settings';
import { CustomerProfilePhoto } from '@/components/customer-profile-photo';
import { MyClubMemberships } from '@/components/customer-clubs';
import { MyCustomerBadges } from '@/components/customer-badges';
import { ErasureDialog } from '@/components/account-erasure';
import { useAccountDomain } from "@/lib/account-domain";
import { MyBusinessApplications } from "@/components/business-application";
import { useLanguage } from '@/lib/language';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useClerk } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Building2, CreditCard, Download, ExternalLink, ShieldAlert } from 'lucide-react';
import {
  useGetMyProfile, getGetMyProfileQueryKey, useUpdateMyProfile, exportMyData,
  useRequestAccountDeletion, useWithdrawMyDeletionRequest, useListMyPaymentMethods, getListMyPaymentMethodsQueryKey,
  useListMyOrganizations, getListMyOrganizationsQueryKey, getGetSessionQueryKey,
} from '@workspace/api-client-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Check, Field, FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { ErrorState } from '@/components/site';
import { LoyaltyBalances } from '@/components/loyalty';
import { BusinessMarketingPreferences } from '@/components/marketing';
import { AccountBookings } from '@/components/booking';
import { FavoritesPanel } from '@/components/favorites';
import { AuthSkeleton, basePath } from '@/lib/auth';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { errorText, roleLabel } from '@/lib/api';

export default function AccountPage() {
  const { t } = useLanguage();
  const domain = useAccountDomain();
  const profile = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey() } });
  if (profile.isLoading) return <AuthSkeleton />;
  if (profile.isError || !profile.data) {
    const title = t("Konto konnte nicht geladen werden.", "Could not load your account.");
    const code = (profile.error as { data?: { code?: string } } | null)?.data?.code;
    if (code === "LEGAL_ACCEPTANCE_REQUIRED") {
      return <CustomerTermsRecovery onAccepted={async () => { await Promise.all([profile.refetch(), domain.refetch()]); }} />;
    }
    return <div className="mx-auto max-w-3xl px-5 pt-12"><ErrorState title={title} onRetry={() => profile.refetch()} /></div>;
  }
  const p = profile.data;
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10">
      <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground rise">{t("Mein Konto", "My account")}</p>
      <h1 className="mt-2 font-display text-5xl sm:text-6xl rise" data-testid="text-account-heading">{t("Hallo, ", "Hello, ")}<span className="market-wine">{p.displayName || 'du'}.</span></h1>
      {p.isPlatformAdmin && <Link href="/admin/bewertungen" className="mt-4 inline-block underline">Bewertungsmoderation</Link>}
      <Link href="/konto/support" className="mt-4 inline-block underline">{t("Meine Supportanfragen", "My support requests")}</Link>
      {p.isPlatformAdmin && <Link href="/admin/startseite" className="ml-4 mt-4 inline-block underline">Startseitengalerie</Link>}
      {p.isPlatformAdmin && <Link href="/admin/plattform" className="ml-4 mt-4 inline-block underline">{t("Plattformübersicht", "Platform overview")}</Link>}
      {p.isPlatformAdmin && <Link href="/admin/support" className="ml-4 mt-4 inline-block underline">Supportfälle</Link>}
      {p.isPlatformAdmin && <Link href="/admin/kunden" className="ml-4 mt-4 inline-block underline">{t("Kundenkonten", "Customer accounts")}</Link>}
      {p.isPlatformAdmin && <Link href="/admin/betriebe" className="ml-4 mt-4 inline-block underline">Betriebe verwalten</Link>}
      {p.isPlatformAdmin && <Link href="/admin/tarife" className="ml-4 mt-4 inline-block underline">Geschäftstarife verwalten</Link>}
      {p.deletionRequested && <p className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm" data-testid="text-deletion-pending">Deine Löschanfrage liegt vor und wird geprüft. Bis zur Bearbeitung bleibt dein Konto nutzbar.</p>}
      <div className="mt-10 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {domain.data && domain.data.domain !== "business" && <CustomerProfilePhoto />}
          <ProfileForm />
          {domain.data && domain.data.domain !== "business" && <>
          <AccountBookings />
          <MyClubMemberships />
          <MyCustomerBadges />
          <CustomerPublicProfileSettings />
          <LoyaltyBalances />
          <BusinessMarketingPreferences />
          <FavoritesPanel />
          </>}
          {domain.data && domain.data.domain !== "consumer" && <><OrganizationsTeaser /><MyBusinessApplications /></>}
        </div>
        <div className="space-y-6">
          {domain.data && domain.data.domain !== "business" && <PaymentPanel />}
          <DataPanel selfService={domain.data?.domain !== "business" && !p.isPlatformAdmin} deletionRequested={p.deletionRequested} requestedAt={p.deletionRequestedAt ?? null} />
        </div>
      </div>
    </div>
  );
}

type CustomerTerms = { version: string; termsPath: string; privacyPath: string };

function CustomerTermsRecovery({ onAccepted }: { onAccepted: () => Promise<void> }) {
  const { t } = useLanguage();
  const [acceptedVersion, setAcceptedVersion] = useState<string>();
  const terms = useQuery({
    queryKey: ['customer-terms'],
    queryFn: ({ signal }) => getBookingData<{ documents: CustomerTerms | null }>('/api/customer-terms', signal),
    retry: false,
  });
  const acceptance = useMutation({
    mutationFn: (version: string) => sendBookingData<void>('/api/me/customer-terms', { version, accepted: true }),
    onSuccess: onAccepted,
  });
  const documents = terms.data?.documents;
  return <div className="mx-auto max-w-3xl px-5 pt-12">
    <section className="space-y-4 rounded-2xl border border-border bg-card p-6 sm:p-8" aria-labelledby="customer-terms-heading">
      <h1 id="customer-terms-heading" className="font-display text-2xl">{t('AGB-Zustimmung fehlt', 'Terms acceptance required')}</h1>
      {terms.isPending && <p role="status">{t('Dokumente werden geladen …', 'Loading documents …')}</p>}
      {terms.isError && <p role="alert">{t('Die Dokumente konnten nicht geladen werden.', 'Could not load the documents.')} <button type="button" className="underline" onClick={() => terms.refetch()}>{t('Erneut laden', 'Reload')}</button></p>}
      {terms.isSuccess && !documents && <p>{t('Die Privatkunden-AGB sind noch nicht freigegeben. Die Zustimmung ist möglich, sobald Bookity sie veröffentlicht.', 'The customer terms are awaiting approval. You can accept them here once Bookity publishes them.')}</p>}
      {documents && <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (acceptedVersion === documents.version && !acceptance.isPending) acceptance.mutate(documents.version);
      }}>
        <p>{t('Lies die Dokumente, um dein bestehendes Privatkonto weiter zu nutzen.', 'Review these documents to continue using your existing customer account.')}</p>
        <div className="flex flex-wrap gap-4">
          <a className="underline" href={basePath + documents.termsPath} target="_blank" rel="noopener">{t('Privatkunden-AGB', 'Customer terms')}</a>
          <a className="underline" href={basePath + documents.privacyPath} target="_blank" rel="noopener">{t('Datenschutzerklärung', 'Privacy notice')}</a>
        </div>
        <Check id="accept-customer-terms" label={t('Ich akzeptiere die Privatkunden-AGB.', 'I accept the customer terms.')}
          checked={acceptedVersion === documents.version} onChange={(checked) => setAcceptedVersion(checked ? documents.version : undefined)}
          disabled={acceptance.isPending} />
        <PrimaryButton testId="button-accept-customer-terms" disabled={acceptedVersion !== documents.version} pending={acceptance.isPending}>
          {t('Zustimmen und weiter', 'Accept and continue')}
        </PrimaryButton>
        <FormStatus error={acceptance.error ? errorText(acceptance.error) : null} />
      </form>}
    </section>
  </div>;
}

function ProfileForm() {
  const { t } = useLanguage();
  const qc = useQueryClient();
  const { openUserProfile } = useClerk();
  const { data: p } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey() } });
  const update = useUpdateMyProfile();
  const [form, setForm] = useState({ displayName: '', phone: '', emailNotifications: true, emailLanguage: 'de' as 'de' | 'en', bookingEmailsEnabled: true, marketingConsent: false });
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const init = useRef<string | null>(null);
  useEffect(() => {
    if (p && init.current !== p.id) {
      init.current = p.id;
      setForm({ displayName: p.displayName, phone: p.phone, emailNotifications: p.emailNotifications, emailLanguage: p.emailLanguage ?? 'de', bookingEmailsEnabled: p.bookingEmailsEnabled ?? true, marketingConsent: p.marketingConsent });
    }
  }, [p]);
  if (!p) return null;
  const nameErr = form.displayName.trim().length === 0 ? 'Bitte gib einen Anzeigenamen an.' : form.displayName.length > 100 ? 'Höchstens 100 Zeichen.' : null;
  const phoneErr = form.phone && !/^[+0-9 ()/-]{4,30}$/.test(form.phone) ? 'Nur Ziffern, Leerzeichen und + ( ) / - erlaubt.' : null;
  const submit = (e: FormEvent) => {
    e.preventDefault(); setErr(null); setOk(null);
    if (nameErr || phoneErr) { setErr('Bitte prüfe die markierten Felder.'); return; }
    update.mutate({ data: { displayName: form.displayName.trim(), phone: form.phone.trim(), emailNotifications: form.emailNotifications, emailLanguage: form.emailLanguage, bookingEmailsEnabled: form.bookingEmailsEnabled, marketingConsent: form.marketingConsent } }, {
      onSuccess: (u) => { qc.setQueryData(getGetMyProfileQueryKey(), u); qc.invalidateQueries({ queryKey: getGetSessionQueryKey() }); setOk(t("Profil gespeichert.", "Profile saved.")); },
      onError: (e2) => setErr(errorText(e2)),
    });
  };
  return (
    <Panel title="Profil & Einstellungen" kicker="Persönlich">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id="account-email" label={t("E-Mail-Adresse", "Email address")} hint={p.emailVerified ? 'Bestätigt. Wird über deinen Anmeldeanbieter verwaltet.' : 'Noch nicht bestätigt. Wird über deinen Anmeldeanbieter verwaltet.'}>
          <div className="flex gap-2">
            <input id="account-email" value={p.email} readOnly className={`${inputCls} bg-muted`} data-testid="input-email" />
            <button type="button" onClick={() => openUserProfile()} className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-secondary" data-testid="button-provider-settings"><ExternalLink className="h-3.5 w-3.5" />Anmeldedaten</button>
          </div>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="account-name" label="Anzeigename" error={nameErr}>
            <input id="account-name" value={form.displayName} maxLength={100} onChange={(e) => setForm({ ...form, displayName: e.target.value })} className={inputCls} aria-invalid={!!nameErr} data-testid="input-display-name" />
          </Field>
          <Field id="account-phone" label={t("Telefon (optional)", "Phone (optional)")} error={phoneErr}>
            <input id="account-phone" type="tel" value={form.phone} maxLength={30} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+49 30 1234567" className={inputCls} data-testid="input-phone" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Check id="booking-emails" label={t("Buchungs-E-Mails", "Booking emails")} hint="Bestätigungen, Umbuchungen und Stornierungen per E-Mail erhalten"
            checked={form.bookingEmailsEnabled} onChange={(v) => setForm({ ...form, bookingEmailsEnabled: v })} />
          <Field id="email-language" label={t("Sprache für Buchungs-E-Mails", "Booking email language")}>
            <select id="email-language" className={inputCls} value={form.emailLanguage} onChange={(event) =>
              setForm({ ...form, emailLanguage: event.target.value === 'en' ? 'en' : 'de' })}>
              <option value="de">Deutsch</option>
              <option value="en">English</option>
            </select>
          </Field>
          <Check id="email-notifications" label={t("E-Mail-Benachrichtigungen", "Email notifications")} hint="Optionale Hinweise und Erinnerungen" checked={form.emailNotifications} onChange={(v) => setForm({ ...form, emailNotifications: v })} />
          <Check id="marketing-consent" label="Neuigkeiten von Bookity" hint="Jederzeit widerrufbar" checked={form.marketingConsent} onChange={(v) => setForm({ ...form, marketingConsent: v })} />
        </div>
        <FormStatus error={err} success={ok} />
        <PrimaryButton pending={update.isPending} testId="button-save-profile">Speichern</PrimaryButton>
      </form>
    </Panel>
  );
}

function OrganizationsTeaser() {
  const { t } = useLanguage();
  const orgs = useListMyOrganizations({ query: { queryKey: getListMyOrganizationsQueryKey() } });
  if (!orgs.data?.length) return null;
  return <Panel title={t("Meine Betriebe", "My businesses")} actions={<Link href="/unternehmen"
    className="inline-flex items-center gap-1 text-sm text-primary hover:underline" data-testid="link-organizations">
    {t("Alle verwalten", "Manage all")}<ArrowUpRight className="h-3.5 w-3.5" />
  </Link>}>
    <ul className="divide-y divide-dashed divide-border">
      {orgs.data.map((org) => <li key={org.id}><Link href={`/unternehmen/${org.id}`}
        className="flex items-center justify-between gap-3 py-3 hover:text-primary" data-testid={`link-org-${org.id}`}>
        <span className="flex items-center gap-2"><Building2 className="h-4 w-4 text-accent" />{org.name}</span>
        <span className="font-mono text-[11px] text-muted-foreground">{roleLabel[org.role] ?? org.role} · {org.published ? t("veröffentlicht", "published") : t("Entwurf", "draft")}</span>
      </Link></li>)}
    </ul>
  </Panel>;
}

function PaymentPanel() {
  const { t } = useLanguage();
  const pm = useListMyPaymentMethods({ query: { queryKey: getListMyPaymentMethodsQueryKey() } });
  const path = '/api/me/payment-methods/stripe-test';
  const config = useQuery({ queryKey: [path], queryFn: () => getBookingData<{ enabled: boolean }>(path) });
  const params = new URLSearchParams(location.search);
  const sessionId = params.get('card_setup');
  const requestedSlug = params.get('buchung');
  const bookingSlug = requestedSlug && /^[a-z0-9-]{1,100}$/.test(requestedSlug) ? requestedSlug : undefined;
  const [accepted, setAccepted] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const complete = useQuery({ queryKey: [path, 'complete', sessionId], enabled: !!sessionId, retry: false,
    queryFn: async () => { await sendBookingData(path + '/complete', { sessionId }); return true; } });
  const start = useMutation({ mutationFn: () => sendBookingData<{ url: string }>(path + '/setup', { requestId, acceptCardSetup: true, saveForFuture: accepted, bookingSlug }),
    onSuccess: ({ url }) => location.assign(url) });
  const refresh = pm.refetch;
  useEffect(() => {
    if (!sessionId || !complete.data) return;
    const url = new URL(location.href);
    url.searchParams.delete('card_setup');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    void refresh();
  }, [sessionId, complete.data, refresh]);
  const showStripe = config.data?.enabled;
  const methods = pm.data?.filter(({ provider }) => !showStripe || provider !== 'beautyhub-simulated');
  const hasCard = methods?.some(({ provider, status }) => provider === 'stripe-test-customer-card' && status === 'active');
  return (
    <Panel title={t("Zahlungsmethoden", "Payment methods")}>
      <div className="rounded-xl bg-secondary/70 p-4 text-sm demo-stripe">
        <p className="flex items-center gap-2 font-semibold"><CreditCard className="h-4 w-4" />{config.data?.enabled
          ? t('Stripe-Karte im Testmodus', 'Stripe card in test mode')
          : t('Kartenhinterlegung ist hier nicht verfügbar', 'Card setup is unavailable here')}</p>
        {config.data?.enabled && <p className="mt-1 text-muted-foreground">{t(
          'Du gibst die Testkartendaten bei Stripe ein. Für eine mögliche Gebühr bei Nichterscheinen entscheidest du bei jeder Buchung separat.',
          'Enter test card details on Stripe. You authorize any possible no-show fee separately for each booking.')}</p>}
      </div>
      <div id="zahlungsmethoden" className="mt-4 scroll-mt-24" data-testid="list-payment-methods">
        {pm.isLoading ? <div className="h-10 animate-pulse rounded-xl bg-muted" /> : pm.isError ? <p className="text-sm text-destructive">{errorText(pm.error)} <button className="underline" onClick={() => pm.refetch()}>Erneut</button></p> : methods?.length ? (
          <ul className="space-y-2 text-sm">{methods.map((m) => <li key={m.id} className="rounded-xl border border-border px-3 py-2">{m.provider === 'beautyhub-simulated' ? 'Simulierte Zahlungsmethode' : m.provider === 'stripe-test-customer-card' ? m.status === 'active' ? t('Stripe-Testkarte hinterlegt', 'Stripe test card saved') : t('Karteneinrichtung ausstehend', 'Card setup pending') : `${m.provider} · ${m.status}`}</li>)}</ul>
        ) : <p className="text-sm text-muted-foreground">Keine Zahlungsreferenzen vorhanden.</p>}
      </div>
      {bookingSlug && <p className="mt-3 text-sm">{t(
        'Ohne Auswahl zum Speichern ist die Karte nur für eine Buchung bei diesem Betrieb verfügbar.',
        'Without permission to save, the card is available for one booking with this business.')}{' '}
        <Link className="underline" href={'/salons/' + bookingSlug}>{t('Zurück zur Buchung', 'Back to booking')}</Link>
      </p>}
      {complete.isFetching && <p role="status">{t('Stripe-Einrichtung wird geprüft …', 'Checking Stripe setup…')}</p>}
      <FormStatus error={complete.error || start.error || config.error ? errorText(complete.error || start.error || config.error) : undefined} />
      {config.data?.enabled && !pm.isPending && !hasCard && !complete.isFetching && <form className="mt-4 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if ((accepted || bookingSlug) && !start.isPending) start.mutate();
      }}>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" required={!bookingSlug} checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)} />
          {t('Ich möchte diese Karte bei Stripe für spätere Buchungen speichern.',
            'I want to save this card with Stripe for future bookings.')}
        </label>
        <PrimaryButton testId="add-stripe-test-card" disabled={!accepted && !bookingSlug} pending={start.isPending}>
          {t('Weiter zu Stripe', 'Continue to Stripe')}
        </PrimaryButton>
      </form>}
    </Panel>
  );
}

function DataPanel({ selfService, deletionRequested, requestedAt }: { selfService: boolean; deletionRequested: boolean; requestedAt: string | null }) {
  const qc = useQueryClient();
  const [exporting, setExporting] = useState(false);
  const del = useRequestAccountDeletion();
  const withdraw = useWithdrawMyDeletionRequest({ mutation: {
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
      setMsg('Löschanfrage zurückgezogen.');
    },
    onError: (error) => setErr(errorText(error)),
  } });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const download = async () => {
    setErr(null); setMsg(null);
    setExporting(true);
    try {
      const data = await exportMyData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bookity-datenexport.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg('Export heruntergeladen.');
    } catch (error) {
      setErr(errorText(error, 'Export fehlgeschlagen.'));
    } finally {
      setExporting(false);
    }
  };
  const requestDeletion = () => {
    setErr(null); setMsg(null);
    del.mutate(undefined, {
      onSuccess: (r) => { setMsg(r.message); qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() }); },
      onError: (e) => setErr(errorText(e)),
    });
  };
  return (
    <Panel title="Deine Daten" kicker="DSGVO">
      <p className="text-sm text-muted-foreground">Lade deine Profildaten, Mitgliedschaften und kontobezogenen Vorgänge als JSON-Datei herunter.</p>
      <div className="mt-3"><PrimaryButton type="button" variant="ghost" pending={exporting} onClick={download} testId="button-export-data"><Download className="h-4 w-4" />Daten exportieren</PrimaryButton></div>
      {selfService ? <div className="mt-6 border-t pt-5"><ErasureDialog /></div> : <div className="mt-6 border-t border-dashed border-border pt-5">
        <p className="flex items-center gap-2 text-sm font-semibold"><ShieldAlert className="h-4 w-4 text-destructive" />Konto löschen</p>
        <p className="mt-1 text-sm text-muted-foreground">Du stellst eine Löschanfrage. Sie wird geprüft, bevor Daten entfernt werden — zum Beispiel, wenn du noch Inhaber:in eines Betriebs bist.</p>
        {requestedAt && <button type="button" className="mt-3 block underline" disabled={withdraw.isPending}
          onClick={() => { setErr(null); setMsg(null); withdraw.mutate({ data: { requestedAt } }); }}>Löschanfrage zurückziehen</button>}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button disabled={deletionRequested || del.isPending} className="mt-3 rounded-full border border-destructive/40 px-5 py-2.5 text-sm text-destructive hover:bg-destructive/10 disabled:opacity-50" data-testid="button-request-deletion">{deletionRequested ? 'Löschung beantragt' : 'Löschung beantragen'}</button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="font-display text-2xl">Löschung wirklich beantragen?</AlertDialogTitle>
              <AlertDialogDescription>Wir prüfen die Anfrage und entfernen danach deine personenbezogenen Daten. Das Konto wird nicht sofort gelöscht.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel data-testid="button-cancel-deletion">Abbrechen</AlertDialogCancel>
              <AlertDialogAction onClick={requestDeletion} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-deletion">Ja, beantragen</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>}
      <div className="mt-4"><FormStatus error={err} success={msg} /></div>
    </Panel>
  );
}
