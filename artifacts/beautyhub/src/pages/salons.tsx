import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { sendBookingData } from '@/lib/booking';
import type { Business } from '@workspace/api-client-react';
import { useLocation, useSearch } from 'wouter';
import { SearchX } from 'lucide-react';
import { type ListBusinessesParams, useListCategories, getListCategoriesQueryKey, useListBusinesses, getListBusinessesQueryKey, useGetMarketplaceSummary, getGetMarketplaceSummaryQueryKey } from '@workspace/api-client-react';
import { BusinessCard, CardSkeleton, FilterBar, type Filters } from '@/components/catalog';
import type { MappedBusiness } from '@/components/services-map';
import { ErrorBoundary } from '@/components/error-boundary';
import { categoryLabel, useLanguage } from '@/lib/language';
import { ErrorState } from '@/components/site';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const ServicesMap = lazy(() => import('@/components/services-map').then(({ ServicesMap }) => ({ default: ServicesMap })));
const wideMapQuery = '(min-width: 64rem)'; // Tailwind's lg breakpoint.

function hasCoordinates(business: Business): business is MappedBusiness {
  const { latitude, longitude } = business;
  return typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 85
    && typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

function MapUnavailable() {
  const { t } = useLanguage();
  return <p role="status" className="rounded-xl border p-4">
    {t('Die Karte konnte nicht geladen werden. Die Ergebnisliste bleibt verfügbar.', 'The map could not load. The result list is still available.')}
  </p>;
}

export default function Salons() {
  const { language, t } = useLanguage();
  const search = useSearch();
  const [activeId, setActiveId] = useState<string>();
  const [mapOpened, setMapOpened] = useState(() => window.matchMedia(wideMapQuery).matches);
  useEffect(() => {
    if (mapOpened) return;
    const viewport = window.matchMedia(wideMapQuery);
    const openOnWideViewport = () => { if (viewport.matches) setMapOpened(true); };
    openOnWideViewport();
    viewport.addEventListener('change', openOnWideViewport);
    return () => viewport.removeEventListener('change', openOnWideViewport);
  }, [mapOpened]);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');
  const [, navigate] = useLocation();
  const filters = useMemo<Filters>(() => {
    const p = new URLSearchParams(search);
    return { q: p.get('q') ?? '', city: p.get('city') ?? '', category: p.get('category') ?? '' };
  }, [search]);
  const searchParams = new URLSearchParams(search);
  const service = searchParams.get('service') ?? '';
  const requestedDate = searchParams.get('date') ?? '';
  const encodedPrice = searchParams.get('maxPriceCents') ?? '';
  const maxPriceCents = /^\d+$/.test(encodedPrice) && Number(encodedPrice) <= 10000000
    ? Number(encodedPrice)
    : undefined;
  const params = useMemo(() => {
    const o: ListBusinessesParams = {};
    if (filters.q.trim()) o.q = filters.q.trim(); if (filters.city) o.city = filters.city; if (filters.category) o.category = filters.category;
    if (service.trim()) o.service = service.trim().slice(0, 100);
    if (maxPriceCents !== undefined) o.maxPriceCents = maxPriceCents;
    if (/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) o.date = requestedDate;
    return o;
  }, [filters, service, maxPriceCents, requestedDate]);
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number }>();
  const [radiusKm, setRadiusKm] = useState(20);
  const [locationError, setLocationError] = useState(false);
  const [locating, setLocating] = useState(false);
  const nearbyEnabled = !!origin && !filters.city;
  const standard = useListBusinesses(params, { query: { queryKey: getListBusinessesQueryKey(params), enabled: !nearbyEnabled } });
  const nearby = useQuery({
    queryKey: ['nearby-businesses', params, origin, radiusKm], enabled: nearbyEnabled,
    queryFn: () => sendBookingData<(Business & { distanceKm: number })[]>('/api/businesses/nearby', { ...params, ...origin, radiusKm }),
    gcTime: 0,
  });
  const list = nearbyEnabled ? nearby : standard;
  const locate = () => {
    setLocationError(false);
    if (!navigator.geolocation) { setLocationError(true); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setOrigin({ latitude: coords.latitude, longitude: coords.longitude });
      setLocating(false);
    }, () => { setLocationError(true); setLocating(false); }, { timeout: 8000, maximumAge: 0 });
  };
  const summary = useGetMarketplaceSummary({ query: { queryKey: getGetMarketplaceSummaryQueryKey() } });
  const setFilters = (f: Filters, serviceName = service, price: number | null | undefined = maxPriceCents, date = requestedDate) => {
    const p = new URLSearchParams();
    if (serviceName) p.set('service', serviceName);
    if (price != null) p.set('maxPriceCents', String(price));
    if (date) p.set('date', date);
    if (f.q) p.set('q', f.q); if (f.city) p.set('city', f.city); if (f.category) p.set('category', f.category);
    const s = p.toString();
    navigate(`/salons${s ? `?${s}` : ''}`, { replace: true });
  };
  const reset = () => { setOrigin(undefined); setLocationError(false); navigate('/salons', { replace: true }); };
  const submitServiceFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('service') ?? '').trim();
    const price = String(data.get('maxPrice') ?? '');
    const category = data.get('category');
    setFilters({ ...filters, category: typeof category === 'string' && category !== 'all' ? category : '' }, name, price === '' ? null : Math.round(Number(price) * 100), String(data.get('date') ?? ''));
  };
  const categories = useListCategories({ query: { queryKey: getListCategoriesQueryKey() } });
  const active = Object.keys(params).length > 0 || nearbyEnabled;
  const count = list.data?.length ?? 0;
  const points = useMemo(() => (list.data as Business[] | undefined)?.filter(hasCoordinates) ?? [], [list.data]);
  const selected = points.some(({ id }) => id === activeId) ? activeId : undefined;
  const showResult = (id: string) => {
    setActiveId(id);
    setMobileView('list');
    requestAnimationFrame(() => document.getElementById('service-result-' + id)?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <div className="mx-auto max-w-7xl px-5 pt-10">
      <div className="market-page-heading"><h1 className="font-display text-5xl sm:text-6xl rise">Services</h1>
      <p className="mt-3 max-w-xl text-muted-foreground">{t("Finde Salons nach Kategorie, Stadt, Leistung oder Preis.", "Find businesses by category, city, service or price.")}</p></div>
      <div className="mt-8"><FilterBar value={filters} cities={summary.data?.cities ?? []} onChange={setFilters} editorial /></div>
      <form key={JSON.stringify([service, maxPriceCents, requestedDate, filters.category])} onSubmit={submitServiceFilters} className="market-filter-panel mt-4 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          {t("Leistung", "Service")}
          <input name="service" type="search" maxLength={100} defaultValue={service} className="rounded-xl border border-border bg-card px-3 py-2" />
        </label>
        <label className="grid gap-1 text-sm">
          {t("Höchstpreis in €", "Maximum price in €")}
          <input name="maxPrice" type="number" min={0} max={100000} step={0.01} defaultValue={maxPriceCents === undefined ? '' : maxPriceCents / 100} className="w-36 rounded-xl border border-border bg-card px-3 py-2" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block">{t("Verfügbar am", "Available on")}</span>
          <input name="date" type="date" defaultValue={requestedDate} className="rounded-xl border border-border bg-card px-3 py-2" />
        </label>
        <div className="grid w-full gap-1 text-sm sm:w-48">
          <label htmlFor="salon-category">{t("Kategorie", "Category")}</label>
          <Select name="category" defaultValue={filters.category || 'all'}>
            <SelectTrigger id="salon-category" className="w-full bg-card">
              <SelectValue placeholder={t("Alle Kategorien", "All categories")} />
            </SelectTrigger>
            <SelectContent style={{ maxHeight: 'min(13rem, var(--radix-select-content-available-height))' }}>
              <SelectItem value="all">{t("Alle Kategorien", "All categories")}</SelectItem>
              {categories.data?.map(({ slug, name }) => <SelectItem value={slug} key={slug}>{categoryLabel(slug, name, language)}</SelectItem>)}
            </SelectContent>
          </Select>
          {categories.isError && <button type="button" onClick={() => void categories.refetch()} className="text-left underline">{t("Kategorien erneut laden", "Reload categories")}</button>}
        </div>
        <button type="submit" className="rounded-xl border border-border px-4 py-2 text-sm">{t("Filter anwenden", "Apply filters")}</button>
      </form>
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
        {nearbyEnabled ? <>
          <label>{t('Umkreis', 'Radius')}{' '}
            <select className="rounded border bg-card p-1" value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value))}>
              {[5, 10, 20, 50, 100].map((km) => <option key={km} value={km}>{km} km</option>)}
            </select>
          </label>
          <button type="button" className="underline" onClick={() => setOrigin(undefined)}>{t('Umkreissuche beenden', 'Stop nearby search')}</button>
        </> : !filters.city && <button type="button" className="underline" disabled={locating} onClick={locate}>
          {locating ? t('Standort wird ermittelt …', 'Locating…') : t('In meiner Nähe suchen', 'Search near me')}
        </button>}
        {locationError && <p role="status">{t('Standort nicht verfügbar. Wähle eine Stadt für deine Suche.', 'Location unavailable. Choose a city to search.')}</p>}
      </div>
      <div className="mt-8 flex items-center justify-between border-b border-border pb-3 text-sm" aria-live="polite">
        <span data-testid="text-result-count">{list.isLoading ? t("Suche läuft …", "Searching…") : list.isError ? '' : t(`${count} ${count === 1 ? 'Betrieb' : 'Betriebe'} gefunden`, `${count} ${count === 1 ? 'business' : 'businesses'} found`)}</span>
        {active && <button onClick={reset} className="underline underline-offset-4 hover:text-primary" data-testid="button-reset-filters">{t("Filter zurücksetzen", "Reset filters")}</button>}
      </div>
      <div className="mt-8">
        {list.isError ? <ErrorState onRetry={() => list.refetch()} /> : list.isLoading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)}</div>
        ) : count === 0 ? (
          <div className="rounded-[1.5rem] border border-dashed border-border bg-card px-6 py-16 text-center" data-testid="state-empty">
            <SearchX className="mx-auto h-8 w-8 text-accent" aria-hidden />
            <p className="mt-4 font-display text-3xl">{t("Hier ist noch niemand.", "No businesses found")}</p>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">{t("Für diese Auswahl gibt es im Entwicklungskatalog keinen Betrieb. Versuch eine andere Kategorie oder entferne Filter.", "Try another category or clear your filters.")}</p>
            <button onClick={reset} className="mt-6 rounded-full bg-primary px-6 py-3 text-primary-foreground active:scale-95" data-testid="button-empty-reset">{t("Alle Salons zeigen", "Show all businesses")}</button>
          </div>
        ) : (
          <>
            <div className="mb-3 flex gap-2 lg:hidden" aria-label={t('Ergebnisansicht', 'Result view')}>
              <button type="button" aria-pressed={mobileView === 'list'} className="rounded-full border px-4 py-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                onClick={() => setMobileView('list')}>{t('Liste', 'List')}</button>
              <button type="button" aria-pressed={mobileView === 'map'} className="rounded-full border px-4 py-2 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                onClick={() => { setMapOpened(true); setMobileView('map'); }}>{t('Karte', 'Map')}</button>
            </div>
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <ul aria-label={t('Suchergebnisse', 'Search results')} className={`grid content-start gap-3 pb-2 sm:grid-cols-2 lg:grid lg:max-h-[min(68vh,42rem)] lg:overflow-y-auto lg:p-1 ${mobileView === 'list' ? '' : 'hidden'}`}>
                {list.data!.map((business) => (
                  <li key={business.id} id={'service-result-' + business.id}
                    className={selected === business.id ? 'rounded-xl ring-2 ring-primary' : undefined}>
                    <BusinessCard b={business} editorial onLocate={hasCoordinates(business) ? () => {
                      setActiveId(business.id);
                      setMapOpened(true);
                      setMobileView('map');
                    } : undefined} />
                    {'distanceKm' in business && typeof business.distanceKm === 'number' && <p className="px-3 py-1 text-sm">
                      {new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(business.distanceKm)} km · {t('Luftlinie', 'straight-line distance')}
                    </p>}
                  </li>
                ))}
              </ul>
              <div className={mobileView === 'map' ? '' : 'hidden lg:block'}>
                {mapOpened && <ErrorBoundary FallbackComponent={MapUnavailable}>
                  <Suspense fallback={<div role="status" className="h-[28rem] rounded-xl border border-border bg-secondary p-4 lg:h-[min(68vh,42rem)]">
                    {t('Karte wird geladen …', 'Loading map …')}
                  </div>}>
                    <ServicesMap points={points} selected={selected} onSelect={showResult} />
                  </Suspense>
                </ErrorBoundary>}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
