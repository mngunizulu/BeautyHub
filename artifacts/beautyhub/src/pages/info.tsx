import { useAuth } from '@clerk/react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useGetSystemStatus, getGetSystemStatusQueryKey, useGetMyProfile, getGetMyProfileQueryKey, useHealthCheck, getHealthCheckQueryKey } from '@workspace/api-client-react';
import { ArrowLink, ErrorState } from '@/components/site';
import { useQuery } from '@tanstack/react-query';
import { getBookingData } from '@/lib/booking';
import { useLanguage } from '@/lib/language';
import { type SystemStatus } from '@workspace/api-client-react';
import { formatDateTime } from '@/lib/format';

export function ForBusiness() {
  const { t } = useLanguage();
  const sys = useGetSystemStatus({ query: { queryKey: getGetSystemStatusQueryKey() } });
  const { isSignedIn } = useAuth();
  return (
    <div className="mx-auto max-w-7xl px-5 pt-12">
      <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground rise">{t("Für Salons, Studios & Praxen", "For salons, studios and practices")}</p>
      <h1 className="mt-3 max-w-4xl font-display text-5xl leading-[1] sm:text-7xl rise">{t("Dein Handwerk verdient eine ", "Your craft deserves a ")}<span className="italic text-primary">{t("ruhige Bühne.", "place to shine.")}</span></h1>
      <p className="mt-6 max-w-2xl text-lg text-muted-foreground">{t("Lege deinen Betrieb an, richte ihn in sechs Schritten ein und veröffentliche ihn, sobald alles stimmt. Du kannst jederzeit unterbrechen und später weitermachen. Ein Konto kann mehrere Betriebe führen.", "Create your business, complete setup in six steps and publish when you are ready. Save your progress at any time. One account can manage multiple businesses.")}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <ArrowLink href={isSignedIn ? '/unternehmen?neu=1' : '/sign-up'} testId="link-create-business">{isSignedIn ? t("Betrieb anlegen", "Create a business") : t("Konto erstellen und Betrieb anlegen", "Create an account and add a business")}</ArrowLink>
      </div>
      <div className="mt-16 grid gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="rounded-[1.5rem] border border-border bg-card p-8">
          <h2 className="font-display text-3xl">{t("Was du heute einrichten kannst", "What you can set up")}</h2>
          <ul className="mt-5 space-y-3">{[t("Profil, Kategorie und Kontaktdaten", "Profile, category and contact details"), t("Standorte mit deutscher Adresse in jeder Stadt", "Locations with a German address"), t("Öffnungszeiten, Vorlaufzeiten und Stornoregeln", "Opening hours, lead times and cancellation rules"), t("Team, Einladungen und Rollen", "Team, invitations and roles"), t("Leistungen mit Varianten, Preisen und Puffern", "Services with variants, prices and buffers")].map((t) => <li key={t} className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-accent" />{t}</li>)}</ul>
        </div>
        <div className="rounded-[1.5rem] bg-secondary p-8 demo-stripe">
          <h2 className="font-display text-3xl">{t("Online-Buchung", "Online booking")}</h2>
          <p className="mt-3 text-muted-foreground">{t("Verwalte Termine und Verfügbarkeiten für deine Standorte.", "Manage appointments and set availability for each business location.")}</p>
          {sys.data && <p className="mt-4 font-mono text-xs">{t("Buchungen", "Bookings")}: {sys.data.bookingEnabled ? t("aktiv", "enabled") : t("deaktiviert", "disabled")} · {t("Konten", "Accounts")}: {sys.data.authenticationEnabled ? t("aktiv", "enabled") : t("deaktiviert", "disabled")}</p>}
        </div>
      </div>
    </div>
  );
}

export function SystemPage() {
  const { t } = useLanguage();
  const profile = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey() } });
  const admin = profile.data?.isPlatformAdmin === true;
  if (profile.isPending) return <p className="p-8" role="status">{t('Wird geladen …', 'Loading…')}</p>;
  return admin ? <SystemStatusPage /> : <p className="p-8" role="alert">{t('Administratorzugriff erforderlich.', 'Administrator access required.')}</p>;
}

function SystemStatusPage() {
  const { t } = useLanguage();
  const h = useHealthCheck({ query: { queryKey: getHealthCheckQueryKey(), refetchInterval: 30000 } });
  const sys = useQuery({ queryKey: ['/api/admin/system'], queryFn: ({ signal }) => getBookingData<Omit<SystemStatus, 'stages'>>('/api/admin/system', signal) });
  const ok = h.data?.status === 'ok';
  return (
    <div className="mx-auto max-w-7xl px-5 pt-12">
      <h1 className="font-display text-5xl sm:text-6xl rise">{t("Systemstatus", "System status")}</h1>
      <p className="mt-3 max-w-xl text-muted-foreground">{t("Aktueller Betriebszustand der Plattform.", "Current platform health and configuration.")}</p>
      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <div className="rounded-[1.5rem] border border-border bg-card p-7" data-testid="card-health">
          <div className="flex items-center justify-between"><h2 className="font-display text-2xl">{t('Gesundheit', 'Health')}</h2>
            <button onClick={() => h.refetch()} className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-secondary" data-testid="button-refresh-health">{h.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("Aktualisieren", "Refresh")}</button></div>
          {h.isLoading ? <div className="mt-4 h-20 animate-pulse rounded bg-muted" /> : h.isError ? <div className="mt-4"><ErrorState title={t("Server nicht erreichbar", "Server unreachable")} onRetry={() => h.refetch()} /></div> : h.data && (
            <div className="mt-5 space-y-2 text-sm">
              <p className="flex items-center gap-2" data-testid="status-health"><span className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-chart-3' : 'bg-accent'} ${ok ? 'animate-pulse' : ''}`} />{ok ? t("Alles in Ordnung", "Operational") : t("Eingeschränkt", "Degraded")}</p>
              <p>Datenbank: {h.data.database === 'connected' ? t("verbunden", "connected") : t("nicht verfügbar", "unavailable")}</p>
              <p className="font-mono text-xs text-muted-foreground">Version {h.data.version} · Stand {formatDateTime(h.data.timestamp)}</p>
            </div>
          )}
        </div>
        <div className="rounded-[1.5rem] bg-primary p-7 text-primary-foreground" data-testid="card-system">
          <h2 className="font-display text-2xl">{t('Grundlagen', 'Configuration')}</h2>
          {sys.isLoading ? <div className="mt-4 h-20 animate-pulse rounded bg-primary-foreground/10" /> : sys.isError ? <button onClick={() => sys.refetch()} className="mt-4 underline" data-testid="button-retry-system">{t('Erneut laden', 'Retry')}</button> : sys.data && (
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              {[[t("Name", "Name"), sys.data.name], [t("Version", "Version"), sys.data.version], [t("Sprache", "Language"), sys.data.locale], [t("Währung", "Currency"), sys.data.currency], [t("Zeitzone", "Time zone"), sys.data.timezone], [t("Modus", "Mode"), sys.data.developmentMode ? t("Entwicklung", "Development") : t("Produktion", "Production")], [t("Buchungen", "Bookings"), sys.data.bookingEnabled ? t("aktiv", "enabled") : t("aus", "disabled")], [t("Konten", "Accounts"), sys.data.authenticationEnabled ? t("aktiv", "enabled") : t("aus", "disabled")]].map(([k, v]) => (
                <div key={k}><dt className="font-mono text-[10px] uppercase opacity-60">{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
