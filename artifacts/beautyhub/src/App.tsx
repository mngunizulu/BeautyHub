import { loadClerkLocalization } from '@/lib/clerk-localization';
import { LanguageProvider, useLanguage } from '@/lib/language';
import { PaletteSync } from '@/components/palette-sync';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ClerkProvider } from '@clerk/react';
import { publishableKeyFromHost } from '@clerk/react/internal';
import { Redirect, Route, Switch, useLocation, useSearch, Router as WouterRouter } from 'wouter';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import Home from '@/pages/home';
import { Layout } from '@/components/site';
import { PageMetadata } from '@/components/page-metadata';
import { ClerkQueryClientCacheInvalidator, RequireAuth, SessionExpiryWatcher, basePath, clerkAppearance, stripBase } from '@/lib/auth';

const ManagementCenter = lazy(() => import('@/pages/management-center'));
const ForBusiness = lazy(() => import('@/pages/info').then(({ ForBusiness }) => ({ default: ForBusiness })));
const SystemPage = lazy(() => import('@/pages/info').then(({ SystemPage }) => ({ default: SystemPage })));
const FullBusinessApplication = lazy(() => import('@/components/business-application').then(({ FullBusinessApplication }) => ({ default: FullBusinessApplication })));
const BusinessRegistration = lazy(() => import('@/components/business-application').then(({ BusinessRegistration }) => ({ default: BusinessRegistration })));
const BusinessApplicationTracking = lazy(() => import('@/components/business-application').then(({ BusinessApplicationTracking }) => ({ default: BusinessApplicationTracking })));
const AnmeldenRedirect = lazy(() => import('@/pages/auth').then(({ AnmeldenRedirect }) => ({ default: AnmeldenRedirect })));
const SignInPage = lazy(() => import('@/pages/auth').then(({ SignInPage }) => ({ default: SignInPage })));
const PostSignIn = lazy(() => import('@/pages/auth').then(({ PostSignIn }) => ({ default: PostSignIn })));
const CustomerPublicProfile = lazy(() => import('@/pages/customer-public-profile'));
const BusinessPricing = lazy(() => import('@/pages/business-pricing'));
const Faq = lazy(() => import('@/pages/faq'));
const SignUpPage = lazy(() => import('@/pages/auth').then(({ SignUpPage }) => ({ default: SignUpPage })));
const PlatformHomepageGallery = lazy(() => import('@/pages/platform-homepage-gallery'));
const PlatformOverview = lazy(() => import('@/pages/platform-overview'));
const SupportPage = lazy(() => import('@/pages/support'));
const PlatformCustomers = lazy(() => import('@/pages/platform-customers'));
const PlatformBusinesses = lazy(() => import('@/pages/platform-businesses'));
const ReviewModerationPage = lazy(() => import('@/pages/review-moderation'));
const Salons = lazy(() => import('@/pages/salons'));
const SalonDetail = lazy(() => import('@/pages/salon-detail'));
const AccountPage = lazy(() => import('@/pages/account'));
const OrganizationsPage = lazy(() => import('@/pages/organizations'));
const WorkspacePage = lazy(() => import('@/pages/workspace'));
const InvitationPage = lazy(() => import('@/pages/invitation'));
const PlatformPlanSettings = lazy(() => import('@/components/saas-plans').then((module) => ({ default: module.PlatformPlanSettings })));

// REQUIRED — copy verbatim.
const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

// REQUIRED — copy verbatim. Empty in dev, auto-set in prod.
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

if (!clerkPubKey) {
  throw new Error('Missing VITE_CLERK_PUBLISHABLE_KEY in .env file');
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      refetchOnWindowFocus: false,
      retry: (n, e) => {
        const s = (e as { status?: number } | null)?.status;
        if (s === 401 || s === 403 || s === 404) return false;
        return n < 2;
      },
    },
  },
});

const AdminSystem = () => <RequireAuth><SystemPage /></RequireAuth>;
const CustomerSupport = () => <RequireAuth><SupportPage /></RequireAuth>;
const AdminHomepageGallery = () => <RequireAuth><PlatformHomepageGallery /></RequireAuth>;
const AdminOverview = () => <RequireAuth><PlatformOverview /></RequireAuth>;
const AdminSupport = () => <RequireAuth><SupportPage admin /></RequireAuth>;
const AdminCustomers = () => <RequireAuth><PlatformCustomers /></RequireAuth>;
const PlatformBusinessApplications = lazy(() => import('@/pages/platform-business-applications'));
const AdminBusinessApplications = () => <RequireAuth><PlatformBusinessApplications /></RequireAuth>;
const BusinessApplicationPayment = lazy(() => import('@/pages/business-application-payment'));
const ApplicationPaymentPage = () => <RequireAuth><BusinessApplicationPayment /></RequireAuth>;
const AdminBusinesses = () => <RequireAuth><PlatformBusinesses /></RequireAuth>;
const AdminPlans = () => <RequireAuth><PlatformPlanSettings /></RequireAuth>;
const ReviewModeration = () => <RequireAuth><ReviewModerationPage /></RequireAuth>;
const Account = () => <RequireAuth><AccountPage /></RequireAuth>;
const Organizations = () => <RequireAuth><OrganizationsPage /></RequireAuth>;
const Workspace = () => <RequireAuth><WorkspacePage /></RequireAuth>;

function Router({ loading }: { loading?: ReactNode }) {
  return (
    <Layout>
      <RoutedErrorBoundary>
        <Suspense fallback={<p role="status" className="mx-auto max-w-7xl px-5 py-10">Seite wird geladen …</p>}>
          {loading ?? <Switch>
            <Route path="/" component={Home} />
            <Route path="/salons" component={Salons} />
            <Route path="/salons/:slug" component={SalonDetail} />
            <Route path="/preise" component={BusinessPricing} />
            <Route path="/faq" component={Faq} />
            <Route path="/anmeldung-weiter" component={PostSignIn} />
            <Route path="/fuer-unternehmen" component={ForBusiness} />
            <Route path="/betriebsantrag/vollantrag" component={FullBusinessApplication} />
            <Route path="/betriebsantrag/status" component={BusinessApplicationTracking} />
            <Route path="/geschaeftsregistrierung/*?" component={BusinessRegistration} />
            <Route path="/betriebsantrag/zahlung/:id" component={ApplicationPaymentPage} />
            <Route path="/sign-in/*?" component={SignInPage} />
            <Route path="/sign-up/*?" component={SignUpPage} />
            <Route path="/anmelden" component={AnmeldenRedirect} />
            <Route path="/signin" component={AnmeldenRedirect} />
            <Route path="/konto/support" component={CustomerSupport} />
            <Route path="/admin/plattform" component={AdminOverview} />
            <Route path="/admin/startseite" component={AdminHomepageGallery} />
            <Route path="/admin/support" component={AdminSupport} />
            <Route path="/admin/kunden" component={AdminCustomers} />
            <Route path="/admin/betriebe" component={AdminBusinesses} />
            <Route path="/admin/betriebsantraege" component={AdminBusinessApplications} />
            <Route path="/admin/tarife" component={AdminPlans} />
            <Route path="/admin/bewertungen" component={ReviewModeration} />
            <Route path="/profil/:id" component={CustomerPublicProfile} />
            <Route path="/konto" component={Account} />
            <Route path="/unternehmen" component={Organizations} />
            <Route path="/unternehmen/:organizationId" component={Workspace} />
            <Route path="/einladung" component={InvitationPage} />
            <Route path="/admin/system" component={AdminSystem} />
            <Route path="/system"><Redirect to="/admin/system" replace /></Route>
            <Route component={NotFound} />
          </Switch>}
        </Suspense>
      </RoutedErrorBoundary>
    </Layout>
  );
}

function MarketplaceScroll() {
  const [pathname] = useLocation();
  const search = useSearch();
  const previous = useRef<string | undefined>(undefined);
  const returning = useRef(false);
  useEffect(() => {
    const onPop = () => { returning.current = true; };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, []);
  useEffect(() => {
    const key = pathname === '/salons' ? pathname + '?' + search : pathname;
    if (previous.current !== undefined && previous.current !== key && !returning.current && !window.location.hash
      && (pathname === '/' || pathname === '/salons' || pathname.startsWith('/salons/'))) window.scrollTo(0, 0);
    previous.current = key;
    returning.current = false;
  }, [pathname, search]);
  return null;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

// Session cache invalidation should not evict public localization assets.
const localizationClient = new QueryClient();

// These routes render a Clerk form or open the managed user profile.
const clerkUiRoutes = new Set(['sign-in', 'sign-up', 'geschaeftsregistrierung', 'einladung', 'konto', 'ops']);

function ClerkProviderWithRoutes() {
  const [location, setLocation] = useLocation();
  const { language, t } = useLanguage();
  const operations = location === '/ops' || location.startsWith('/ops/');
  const hasClerkUi = clerkUiRoutes.has(location.split('/')[1] ?? '');
  const locale = useQuery({
    queryKey: ['clerk-localization', language],
    queryFn: () => loadClerkLocalization(language),
    enabled: hasClerkUi,
    staleTime: Infinity,
    gcTime: Infinity,
  }, localizationClient);
  const loading = hasClerkUi && !locale.data
    ? <div className="mx-auto max-w-7xl px-5 py-10">
        {locale.isError
          ? <button type="button" className="underline" onClick={() => void locale.refetch()}>{t('Sprache erneut laden', 'Reload language')}</button>
          : <p role="status">{t('Seite wird geladen …', 'Loading page …')}</p>}
      </div>
    : undefined;
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={locale.data}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <PaletteSync />
        <TooltipProvider>
          <SessionExpiryWatcher loginPath={operations ? "/ops" : "/sign-in"} />
          <PageMetadata />
          <MarketplaceScroll />
          {operations ? <Suspense fallback={<p role="status">Management Center wird geladen …</p>}>
            {loading ?? <ManagementCenter />}
          </Suspense> : <Router loading={loading} />}
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <LanguageProvider><ClerkProviderWithRoutes /></LanguageProvider>
    </WouterRouter>
  );
}

export default App;
