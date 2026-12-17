import { categoryLabel, useLanguage } from '@/lib/language';
import { getGetPublicGalleryImageUrl } from '@workspace/api-client-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { MapPin, Search, X } from 'lucide-react';
import type { Business } from '@workspace/api-client-react';
import { ReviewSummary } from '@/components/public-reviews';
import { FavoriteButton } from '@/components/favorites';
import { DemoBadge } from '@/components/site';
import { formatCents, imageFor } from '@/lib/format';

export type Filters = { q: string; city: string; category: string };

export function BusinessCard({ b, index = 0, editorial = false, onLocate }: { b: Business; index?: number; editorial?: boolean; onLocate?: () => void }) {
  const { language, t } = useLanguage();
  if (editorial) return (
    <article className="relative overflow-hidden rounded-xl border border-card-border bg-card shadow-sm">
      <CardDestination slug={b.slug} onLocate={onLocate} label={t(`${b.name} auf der Karte anzeigen`, `Show ${b.name} on the map`)}>
        <div className="relative aspect-[2.3/1] overflow-hidden">
          <img src={b.coverPhotoId ? getGetPublicGalleryImageUrl(b.coverPhotoId) : imageFor(b.imageKey)}
            alt={b.coverPhotoAlt ?? ''} loading="lazy" className="h-full w-full object-cover transition-transform group-hover:scale-105" />
          {b.isDemo && <DemoBadge className="absolute left-2 top-2 bg-background/95" />}
        </div>
        <div className="px-3 pt-2">
          <h3 className="font-bold" data-testid={`text-business-name-${b.slug}`}>{b.name}</h3>
          <p className="text-xs text-muted-foreground">{categoryLabel(b.categorySlug, b.categoryName, language)}</p>
        </div>
      </CardDestination>
      <div className="absolute top-2 right-2"><FavoriteButton id={b.id} slug={b.slug} compact /></div>
      <div className="flex flex-wrap items-end justify-between gap-2 px-3 pt-1 pb-2 text-xs">
        <div className="grid gap-1">
          <ReviewSummary summary={b.reviewSummary} />
          <span className="inline-flex items-center gap-1"><MapPin className="market-gold size-3.5" aria-hidden />{b.city}</span>
          {onLocate && <Link href={`/salons/${b.slug}`} className="underline">{t("Profil ansehen", "View profile")}</Link>}
        </div>
        <div className="flex flex-col items-end gap-1">
          {b.minPriceCents != null && <span className="font-semibold">ab {formatCents(b.minPriceCents, language)}</span>}
          <Link href={`/salons/${b.slug}#salon-booking`} className="market-register rounded-lg px-4 py-1"
            aria-label={t(`Bei ${b.name} buchen`, `Book with ${b.name}`)}>{t("Buchen", "Book")}</Link>
        </div>
      </div>
    </article>
  );
  return (
    <Link href={`/salons/${b.slug}`} data-testid={`card-business-${b.slug}`}
      className="group rise block overflow-hidden rounded-[1.4rem] border border-card-border bg-card transition-all duration-500 hover:-translate-y-1 hover:shadow-lg"
      style={{ animationDelay: `${index * 80}ms` }}>
      <div className="relative aspect-[4/3] overflow-hidden">
        <img src={b.coverPhotoId ? getGetPublicGalleryImageUrl(b.coverPhotoId) : imageFor(b.imageKey)} alt={b.coverPhotoAlt ?? `Atmosphäre bei ${b.name}`} loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" />
        {b.isDemo && <DemoBadge className="absolute left-3 top-3 bg-background/90 backdrop-blur" />}
      </div>
      <div className="p-5">
        <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{categoryLabel(b.categorySlug, b.categoryName, language)}</p>
        <h3 className="mt-1 font-display text-2xl" data-testid={`text-business-name-${b.slug}`}>{b.name}</h3>
        <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{b.description}</p>
        <div className="mt-4 flex items-end justify-between border-t border-dashed border-border pt-4 text-sm">
          <span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-accent" />{b.district}, {b.city}</span>
          <span className="text-right">
            {b.minPriceCents != null ? <><span className="text-muted-foreground">{t("ab ", "from ")}</span><span className="font-semibold text-primary">{formatCents(b.minPriceCents, language)}</span></> : <span className="text-muted-foreground">{t("Preise im Profil", "See profile for prices")}</span>}
            <span className="block font-mono text-[10px] text-muted-foreground">{b.serviceCount} Leistungen</span>
          </span>
        </div>
      </div>
    </Link>
  );
}

function CardDestination({ slug, onLocate, label, children }: {
  slug: string; onLocate?: () => void; label: string; children: ReactNode;
}) {
  const className = 'group block w-full text-left';
  if (onLocate) {
    return <button type="button" className={className} data-testid={`card-business-${slug}`} aria-label={label} onClick={onLocate}>{children}</button>;
  }
  return <Link href={`/salons/${slug}`} data-testid={`card-business-${slug}`} className={className}>{children}</Link>;
}

export function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[1.4rem] border border-card-border bg-card" aria-hidden>
      <div className="aspect-[4/3] animate-pulse bg-muted" />
      <div className="space-y-3 p-5"><div className="h-3 w-20 animate-pulse rounded bg-muted" /><div className="h-6 w-40 animate-pulse rounded bg-muted" /><div className="h-4 w-full animate-pulse rounded bg-muted" /></div>
    </div>
  );
}

export function FilterBar({ value, cities, onChange, bookingAction = false, editorial = false }: { value: Filters; cities: string[]; onChange: (f: Filters) => void; bookingAction?: boolean; editorial?: boolean }) {
  const { t } = useLanguage();
  const [q, setQ] = useState(value.q);
  const ref = useRef(onChange); ref.current = onChange;
  const valRef = useRef(value); valRef.current = value;
  useEffect(() => { setQ(value.q); }, [value.q]);
  useEffect(() => {
    if (q === valRef.current.q) return;
    const t = setTimeout(() => ref.current({ ...valRef.current, q }), 320);
    return () => clearTimeout(t);
  }, [q]);

  const searchField = (
    <label className="flex flex-1 items-center gap-3 rounded-2xl px-4 py-3 focus-within:bg-secondary/60 transition-colors">
          <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
          <span className="sr-only">{t("Salonname oder Leistung suchen", "Search by business name or service")}</span>
          <input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} placeholder={editorial ? t("Leistung oder Salonname", "Service or business name") : t("Salonname oder Leistung", "Business name or service")} className="w-full bg-transparent outline-none placeholder:text-muted-foreground" data-testid="input-search" />
          {q && <button type="button" onClick={() => { setQ(''); onChange({ ...value, q: '' }); }} aria-label={t("Suche leeren", "Clear search")} className="rounded-full p-1 hover:bg-muted" data-testid="button-clear-search"><X className="h-3.5 w-3.5" /></button>}
        </label>
  );
  const cityField = (
    <label className="flex items-center gap-2 rounded-2xl px-4 py-3 sm:border-l sm:border-border">
          <MapPin className="h-4 w-4 text-accent" aria-hidden />
          <span className="sr-only">{t("Stadt", "City")}</span>
          <select value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value })} className="bg-transparent outline-none" data-testid="select-city">
            <option value="">{t("Alle Städte", "All cities")}</option>
            {cities.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
  );

  return (
    <div className="space-y-4">
      <form role="search" onSubmit={(e) => { e.preventDefault(); onChange({ ...value, q }); }}
        className={`flex flex-col gap-2 rounded-[1.4rem] border border-border bg-card p-2 shadow-md sm:flex-row ${editorial ? "market-search" : ""}`}>
        {editorial ? cityField : searchField}
        {editorial ? searchField : cityField}
        <button type="submit" className="rounded-2xl bg-primary px-6 py-3 text-primary-foreground transition-transform active:scale-95" data-testid="button-search">{bookingAction ? t("Jetzt buchen", "Book now") : t("Suchen", "Search")}</button>
      </form>
    </div>
  );
}
