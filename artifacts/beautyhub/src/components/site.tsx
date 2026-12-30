import { recordSiteEvent } from '@/lib/site-statistics';
import { SupportNotifications } from '@/components/support-notifications';
import { useLanguage } from '@/lib/language';
import { BrandLogo } from '@/components/brand-logo';
import { CookieSettings } from '@/components/cookie-settings';
import storeBadges from '@/assets/theme-4/stores.webp';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ChevronDown, Globe2, AlertTriangle, ArrowUpRight, Building2, FlaskConical, LogOut, Menu, RotateCw, UserRound, X } from 'lucide-react';
import { useAuth, useClerk, useUser } from '@clerk/react';
import { useGetMarketplaceSummary, getGetMarketplaceSummaryQueryKey, useListMyOrganizations, getListMyOrganizationsQueryKey } from '@workspace/api-client-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { basePath } from '@/lib/auth';

const nav = [
  { href: '/', label: 'Startseite' },
  { href: '/#kategorien', label: 'Kategorien' },
  { href: '/salons', label: 'Services' },
  { href: '/fuer-unternehmen', label: 'Für Unternehmen' },
];

export function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center py-1" data-testid="link-home">
      <BrandLogo className="w-28 sm:w-36" />
    </Link>
  );
}

export function DemoBadge({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border border-accent/60 bg-accent/20 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-foreground ${className}`} data-testid="badge-demo">
      <FlaskConical className="h-3 w-3" aria-hidden /> Synthetischer Demo-Betrieb
    </span>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || 'B';
}

function SessionChip() {
  const { t } = useLanguage();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [, navigate] = useLocation();
  const organizations = useListMyOrganizations({ query: { queryKey: [...getListMyOrganizationsQueryKey()], enabled: !!isSignedIn } });
  if (!isLoaded) return <span className="h-9 w-24 animate-pulse rounded-full bg-muted" aria-hidden />;
  if (!isSignedIn) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/sign-in" className="rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground" data-testid="link-anmelden">{t('Anmelden', 'Sign in')}</Link>
        <Link href="/sign-up" className="market-register rounded-xl px-4 py-2 text-sm transition-transform active:scale-95" data-testid="link-registrieren">{t('Konto erstellen', 'Create account')}</Link>
      </div>
    );
  }
  const name = user?.fullName || user?.primaryEmailAddress?.emailAddress || 'Konto';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 text-sm hover:border-primary" data-testid="button-user-menu">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary font-mono text-[11px] text-primary-foreground">{initials(name)}</span>
        <span className="max-w-[9rem] truncate" data-testid="text-user-name">{name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">{user?.primaryEmailAddress?.emailAddress}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/konto')} data-testid="menu-konto"><UserRound className="mr-2 h-4 w-4" />{t('Mein Konto', 'My account')}</DropdownMenuItem>
        {!!organizations.data?.length && <DropdownMenuItem onSelect={() => navigate('/unternehmen')} data-testid="menu-unternehmen"><Building2 className="mr-2 h-4 w-4" />{t('Meine Betriebe', 'My businesses')}</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut({ redirectUrl: basePath || '/' })} data-testid="button-logout"><LogOut className="mr-2 h-4 w-4" />{t('Abmelden', 'Sign out')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileAuthLinks({ close }: { close: () => void }) {
  const { t } = useLanguage();
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const organizations = useListMyOrganizations({ query: { queryKey: [...getListMyOrganizationsQueryKey()], enabled: !!isSignedIn } });
  if (!isLoaded) return null;
  const items = isSignedIn ? [{ href: '/konto', label: t('Mein Konto', 'My account') }, ...(organizations.data?.length ? [{ href: '/unternehmen', label: t('Meine Betriebe', 'My businesses') }] : [])] : [{ href: '/sign-in', label: t('Anmelden', 'Sign in') }, { href: '/sign-up', label: t('Registrieren', 'Create account') }];
  return (
    <>
      {items.map((n) => <Link key={n.href} href={n.href} onClick={close} className="block py-3 font-display text-2xl" data-testid={`link-mobile-${n.href.slice(1)}`}>{n.label}</Link>)}
      {isSignedIn && <button onClick={() => { close(); void signOut({ redirectUrl: basePath || '/' }); }} className="block py-3 font-display text-2xl text-primary" data-testid="button-mobile-logout">{t('Abmelden', 'Sign out')}</button>}
    </>
  );
}

function FooterCities() {
  const s = useGetMarketplaceSummary({ query: { queryKey: getGetMarketplaceSummaryQueryKey() } });
  return <>{s.data?.cities.slice(0, 6).map((c) => <Link key={c} href={`/salons?city=${encodeURIComponent(c)}`} className="block hover:text-accent">{c}</Link>)}</>;
}

function LanguageSwitch() {
  const { language, setLanguage, t } = useLanguage();
  return <div className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border p-1 text-xs"
    role="group" aria-label={t('Sprache', 'Language')}>
    <Globe2 className="ml-1 size-4" aria-hidden />
    {(['de', 'en'] as const).map((option) => <button key={option} type="button" lang={option}
      aria-pressed={language === option} aria-label={option === 'de' ? 'Deutsch' : 'English'}
      className="rounded-full px-2 py-1 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
      onClick={() => setLanguage(option)}>{option.toUpperCase()}</button>)}
  </div>;
}

export function Layout({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  const navLabel = (label: string) => ({
    Startseite: t('Startseite', 'Home'), Kategorien: t('Kategorien', 'Categories'),
    'Für Unternehmen': t('Für Unternehmen', 'For businesses'),
  })[label] ?? label;
  const [loc] = useLocation();
  useEffect(() => {
    if (loc === '/') recordSiteEvent('home_view');
    else if (loc === '/salons') recordSiteEvent('services_view');
    else if (loc.startsWith('/salons/')) recordSiteEvent('business_view');
  }, [loc]);
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  return (
    <div className={`flex min-h-[100dvh] flex-col ${loc === "/" ? "market-layout" : loc.startsWith("/salons") || loc.startsWith("/konto") || loc.startsWith("/unternehmen") || loc.startsWith("/admin") ? "market-interior" : ""}`}>
      <a href="#inhalt" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">{t('Zum Inhalt springen', 'Skip to content')}</a>
      {loc !== '/' && <div className="demo-stripe border-b border-accent/40 bg-secondary text-center font-mono text-[11px] py-1.5 px-4" data-testid="text-stage-banner">
        {t("Demo-Betriebe sind gekennzeichnet", "Demo businesses are marked")}
      </div>}
      <header onKeyDown={(event) => {
        if (!open || event.key !== 'Escape') return;
        event.preventDefault();
        setOpen(false);
        menuButton.current?.focus();
      }} className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3">
          <Logo />
          <nav className="hidden items-center gap-4 lg:flex xl:gap-7" aria-label={t("Hauptnavigation", "Main navigation")}>
            {nav.map((n) => n.href === '/#kategorien' ? (
              <a key={n.href} href={`${basePath}/#kategorien`} className="inline-flex items-center gap-1 text-sm font-semibold hover:text-primary">{navLabel(n.label)}<ChevronDown className="size-4" aria-hidden /></a>
            ) : (
              <Link key={n.href} href={n.href} aria-current={loc === n.href ? "page" : undefined} data-testid={`link-nav-${n.href.slice(1)}`}
                className={`relative text-sm after:absolute after:-bottom-1 after:left-0 after:h-px after:w-full after:origin-left after:bg-accent after:transition-transform after:duration-300 ${(n.href === '/' ? loc === '/' : loc.startsWith(n.href)) ? 'text-primary after:scale-x-100' : 'text-foreground/75 hover:text-foreground after:scale-x-0 hover:after:scale-x-100'}`}>
                {navLabel(n.label)}
              </Link>
            ))}
            <SupportNotifications />
            <SessionChip />
            <LanguageSwitch />
          </nav>
          <button ref={menuButton} type="button" className="lg:hidden rounded-full p-2 hover:bg-secondary" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-navigation" aria-label={open ? t('Menü schließen', 'Close menu') : t('Menü öffnen', 'Open menu')} data-testid="button-menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <nav id="mobile-navigation" hidden={!open} className="border-t border-border px-5 py-4 lg:hidden rise" aria-label="Mobile Navigation">
          {nav.map((n) => n.href === '/#kategorien' ? (
            <a key={n.href} href={`${basePath}/#kategorien`} onClick={() => setOpen(false)} className="block py-3 font-display text-2xl">{navLabel(n.label)}</a>
          ) : (
            <Link key={n.href} href={n.href} aria-current={loc === n.href ? "page" : undefined} onClick={() => setOpen(false)} className="block py-3 font-display text-2xl" data-testid={`link-mobile-${n.href.slice(1)}`}>{navLabel(n.label)}</Link>
          ))}
          <div className="my-2"><LanguageSwitch /></div>
          <SupportNotifications />
          <MobileAuthLinks close={() => setOpen(false)} />
        </nav>
      </header>
      <main id="inhalt" tabIndex={-1} className="flex-1 scroll-mt-24">{children}</main>
      <footer className="market-footer mt-5 text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 md:grid-cols-[1.4fr_1fr_1fr_1fr_1.2fr]">
          <div>
            <BrandLogo className="w-36" light />
            <p className="mt-4 max-w-md text-sm opacity-70">{t("Dein Marktplatz für Beauty, Wellness und Self-Care in Deutschland.", "Your marketplace for beauty, wellness and self-care in Germany.")}</p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-mono text-[11px] uppercase tracking-wider opacity-60">Bookity</p>
            <Link href="/salons" className="block hover:text-accent">{t('Alle Salons', 'All businesses')}</Link>
            <FooterCities />
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-semibold">{t('Service', 'Service')}</p>
            <Link href="/faq" className="block hover:underline">{t('Häufige Fragen', 'FAQ')}</Link>
            <Link href="/konto/support" className="block hover:underline">{t('Hilfe & Support', 'Help & support')}</Link>
            <Link href="/konto" className="block hover:underline">{t('Meine Termine', 'My appointments')}</Link>
            <CookieSettings />
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-mono text-[11px] uppercase tracking-wider opacity-60">{t('Für Businesses', 'For businesses')}</p>
            <Link href="/preise" className="block hover:underline">{t('Preise', 'Pricing')}</Link>
            <Link href="/fuer-unternehmen" className="block hover:text-accent">{t('Für Unternehmen', 'For businesses')}</Link>
            <Link href="/konto" className="block hover:text-accent">{t('Konto', 'Account')}</Link>

          </div>
          {loc === '/' && <div className="space-y-1 text-sm">
            <p className="font-semibold">Bookity App</p>
            <p className="text-xs">Vorschau aus dem Designentwurf</p>
            <img src={storeBadges} alt="App Store und Google Play – Designvorschau" loading="lazy" className="mt-2 w-full max-w-52 rounded" />
          </div>}
        </div>
      </footer>
    </div>
  );
}

export function ErrorState({ title = 'Das hat nicht geklappt.', onRetry }: { title?: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center" data-testid="state-error">
      <AlertTriangle className="mx-auto h-6 w-6 text-destructive" aria-hidden />
      <p className="mt-3 font-display text-2xl">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">Die Daten konnten gerade nicht geladen werden.</p>
      <button onClick={onRetry} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm text-primary-foreground transition-transform active:scale-95" data-testid="button-retry">
        <RotateCw className="h-4 w-4" /> Erneut versuchen
      </button>
    </div>
  );
}

export function ArrowLink({ href, children, testId }: { href: string; children: ReactNode; testId: string }) {
  return (
    <Link href={href} data-testid={testId} className="group inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-primary-foreground transition-all hover:bg-primary/90 active:scale-[.97]">
      {children}
      <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
    </Link>
  );
}
