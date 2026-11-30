import storeBadges from '@/assets/theme-4/stores.webp';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ChevronDown, AlertTriangle, ArrowUpRight, Building2, FlaskConical, Flower2, LogOut, Menu, RotateCw, UserRound, X } from 'lucide-react';
import { useAuth, useClerk, useUser } from '@clerk/react';
import { useGetMarketplaceSummary, getGetMarketplaceSummaryQueryKey } from '@workspace/api-client-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { basePath } from '@/lib/auth';

const nav = [
  { href: '/', label: 'Startseite' },
  { href: '/#kategorien', label: 'Kategorien' },
  { href: '/salons', label: 'Salons entdecken' },
  { href: '/fuer-unternehmen', label: 'Für Unternehmen' },
  { href: '/system', label: 'Fahrplan' },
];

export function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2 group" data-testid="link-home">
      <Flower2 className="market-gold size-7" strokeWidth={1.4} aria-hidden />
      <span className="font-display text-2xl font-semibold">BeautyHub</span>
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
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [, navigate] = useLocation();
  if (!isLoaded) return <span className="h-9 w-24 animate-pulse rounded-full bg-muted" aria-hidden />;
  if (!isSignedIn) {
    return (
      <div className="flex items-center gap-2">
        <Link href="/sign-in" className="rounded-full border border-border px-4 py-2 text-sm transition-colors hover:border-primary hover:bg-primary hover:text-primary-foreground" data-testid="link-anmelden">Anmelden</Link>
        <Link href="/sign-up" className="market-register rounded-xl px-4 py-2 text-sm transition-transform active:scale-95" data-testid="link-registrieren">Konto erstellen</Link>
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
        <DropdownMenuItem onSelect={() => navigate('/konto')} data-testid="menu-konto"><UserRound className="mr-2 h-4 w-4" />Mein Konto</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/unternehmen')} data-testid="menu-unternehmen"><Building2 className="mr-2 h-4 w-4" />Meine Betriebe</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut({ redirectUrl: basePath || '/' })} data-testid="button-logout"><LogOut className="mr-2 h-4 w-4" />Abmelden</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileAuthLinks({ close }: { close: () => void }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  if (!isLoaded) return null;
  const items = isSignedIn ? [{ href: '/konto', label: 'Mein Konto' }, { href: '/unternehmen', label: 'Meine Betriebe' }] : [{ href: '/sign-in', label: 'Anmelden' }, { href: '/sign-up', label: 'Registrieren' }];
  return (
    <>
      {items.map((n) => <Link key={n.href} href={n.href} onClick={close} className="block py-3 font-display text-2xl" data-testid={`link-mobile-${n.href.slice(1)}`}>{n.label}</Link>)}
      {isSignedIn && <button onClick={() => { close(); void signOut({ redirectUrl: basePath || '/' }); }} className="block py-3 font-display text-2xl text-primary" data-testid="button-mobile-logout">Abmelden</button>}
    </>
  );
}

function FooterCities() {
  const s = useGetMarketplaceSummary({ query: { queryKey: getGetMarketplaceSummaryQueryKey() } });
  return <>{s.data?.cities.slice(0, 6).map((c) => <Link key={c} href={`/salons?city=${encodeURIComponent(c)}`} className="block hover:text-accent">{c}</Link>)}</>;
}

export function Layout({ children }: { children: ReactNode }) {
  const [loc] = useLocation();
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  return (
    <div className={`flex min-h-[100dvh] flex-col ${loc === "/" ? "market-layout" : loc.startsWith("/salons") || loc.startsWith("/konto") || loc.startsWith("/unternehmen") || loc.startsWith("/admin") ? "market-interior" : ""}`}>
      <a href="#inhalt" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Zum Inhalt springen</a>
      {loc !== '/' && <div className="demo-stripe border-b border-accent/40 bg-secondary text-center font-mono text-[11px] py-1.5 px-4" data-testid="text-stage-banner">
        Konten, Marktplatz und Betriebsverwaltung aktiv · Demo-Betriebe sind gekennzeichnet
      </div>}
      <header onKeyDown={(event) => {
        if (!open || event.key !== 'Escape') return;
        event.preventDefault();
        setOpen(false);
        menuButton.current?.focus();
      }} className="sticky top-0 z-40 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3">
          <Logo />
          <nav className="hidden items-center gap-4 lg:flex xl:gap-7" aria-label="Hauptnavigation">
            {nav.map((n) => n.href === '/#kategorien' ? (
              <a key={n.href} href={`${basePath}/#kategorien`} className="inline-flex items-center gap-1 text-sm font-semibold hover:text-primary">{n.label}<ChevronDown className="size-4" aria-hidden /></a>
            ) : (
              <Link key={n.href} href={n.href} aria-current={loc === n.href ? "page" : undefined} data-testid={`link-nav-${n.href.slice(1)}`}
                className={`relative text-sm after:absolute after:-bottom-1 after:left-0 after:h-px after:w-full after:origin-left after:bg-accent after:transition-transform after:duration-300 ${(n.href === '/' ? loc === '/' : loc.startsWith(n.href)) ? 'text-primary after:scale-x-100' : 'text-foreground/75 hover:text-foreground after:scale-x-0 hover:after:scale-x-100'}`}>
                {loc === '/' && n.href === '/salons' ? 'Salons' : loc === '/' && n.href === '/fuer-unternehmen' ? 'Für Businesses' : n.label}
              </Link>
            ))}
            <SessionChip />
          </nav>
          <button ref={menuButton} type="button" className="lg:hidden rounded-full p-2 hover:bg-secondary" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="mobile-navigation" aria-label={open ? 'Menü schließen' : 'Menü öffnen'} data-testid="button-menu">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <nav id="mobile-navigation" hidden={!open} className="border-t border-border px-5 py-4 lg:hidden rise" aria-label="Mobile Navigation">
          {nav.map((n) => n.href === '/#kategorien' ? (
            <a key={n.href} href={`${basePath}/#kategorien`} onClick={() => setOpen(false)} className="block py-3 font-display text-2xl">{n.label}</a>
          ) : (
            <Link key={n.href} href={n.href} aria-current={loc === n.href ? "page" : undefined} onClick={() => setOpen(false)} className="block py-3 font-display text-2xl" data-testid={`link-mobile-${n.href.slice(1)}`}>{n.label}</Link>
          ))}
          <MobileAuthLinks close={() => setOpen(false)} />
        </nav>
      </header>
      <main id="inhalt" tabIndex={-1} className="flex-1 scroll-mt-24">{children}</main>
      <footer className="market-footer mt-5 text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 md:grid-cols-[1.4fr_1fr_1fr_1fr_1.2fr]">
          <div>
            <p className="flex items-center gap-2 font-display text-3xl"><Flower2 className="size-7 text-[#e7c6a2]" strokeWidth={1.4} aria-hidden />BeautyHub</p>
            <p className="mt-4 max-w-md text-sm opacity-70">Dein Marktplatz für Beauty, Wellness und Self-Care in Deutschland.</p>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-mono text-[11px] uppercase tracking-wider opacity-60">BeautyHub</p>
            <Link href="/salons" className="block hover:text-accent">Alle Salons</Link>
            <FooterCities />
          </div>
          <div className="space-y-1 text-sm">
            <p className="font-semibold">Service</p>
            <Link href="/konto/support" className="block hover:underline">Hilfe &amp; Support</Link>
            <Link href="/konto" className="block hover:underline">Meine Termine</Link>
          </div>
          <div className="space-y-2 text-sm">
            <p className="font-mono text-[11px] uppercase tracking-wider opacity-60">Für Businesses</p>
            <Link href="/fuer-unternehmen" className="block hover:text-accent">Für Unternehmen</Link>
            <Link href="/system" className="block hover:text-accent">System & Fahrplan</Link>
            <Link href="/konto" className="block hover:text-accent">Konto</Link>
            <Link href="/unternehmen" className="block hover:text-accent">Meine Betriebe</Link>
          </div>
          {loc === '/' && <div className="space-y-1 text-sm">
            <p className="font-semibold">BeautyHub App</p>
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
