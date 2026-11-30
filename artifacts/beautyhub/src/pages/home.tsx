import { useQuery } from '@tanstack/react-query';
import { getBookingData } from '@/lib/booking';
import { homepageImagesPath, type HomepagePlacement } from '@/lib/homepage-images';
import { Link, useLocation } from 'wouter';
import { ArrowRight, ArrowUpRight, Brush, CalendarDays, Check, Diamond, ShieldCheck, Droplet, Flower2, Hand, Heart, Paintbrush, Scissors, Search, Sparkles, UserRound, type LucideIcon } from 'lucide-react';
import { getListCategoriesQueryKey, useListCategories, useGetMarketplaceSummary, getGetMarketplaceSummaryQueryKey, useListBusinesses, getListBusinessesQueryKey } from '@workspace/api-client-react';
import { BusinessCard, CardSkeleton, FilterBar, type Filters } from '@/components/catalog';
import { ErrorState } from '@/components/site';
const artwork = import.meta.glob<string>('../assets/theme-4/*.webp', { eager: true, import: 'default' });
const art = (name: string) => artwork[`../assets/theme-4/${name}.webp`];

const categoryIcons: Readonly<Record<string, LucideIcon>> = {
  friseur: Scissors,
  barbershop: Brush,
  nagelstudio: Hand,
  kosmetik: UserRound,
  massage: Flower2,
  wellness: Heart,
  'augenbrauen-wimpern': Sparkles,
  koerperbehandlungen: Droplet,
  haarentfernung: Sparkles,
  'tattoo-piercing': Paintbrush,
};

const featured = ['friseur', 'barbershop', 'nagelstudio', 'kosmetik', 'massage', 'wellness'];
const categoryPhotos: Readonly<Partial<Record<string, string>>> = {
  friseur: 'hair', barbershop: 'barber', nagelstudio: 'nails', kosmetik: 'facial', massage: 'massage', wellness: 'wellness',
};

const testimonials = [
  { photo: 'julia', name: 'Julia S., Berlin', text: 'Super einfache Buchung und eine tolle Auswahl an Salons in meiner Stadt.' },
  { photo: 'emre', name: 'Emre K., Hamburg', text: 'Endlich kann ich meine Beauty-Termine flexibel online buchen.' },
  { photo: 'laura', name: 'Laura M., München', text: 'Toller Service, transparente Preise und wirklich hochwertige Salons.' },
];

const bookingSteps = [
  { Icon: Search, title: 'Service finden', description: 'Vergleiche Leistungen, Preise und Salons in deiner Nähe.' },
  { Icon: CalendarDays, title: 'Termin buchen', description: 'Wähle eine freie Uhrzeit bei einem Salon mit Onlinebuchung.' },
  { Icon: Check, title: 'Schön fühlen', description: 'Deinen bestätigten Termin findest du in deinem Konto.' },
];

export default function Home() {
  const [, navigate] = useLocation();
  const summary = useGetMarketplaceSummary({ query: { queryKey: getGetMarketplaceSummaryQueryKey() } });
  const list = useListBusinesses(undefined, { query: { queryKey: getListBusinessesQueryKey() } });
  const go = (f: Filters) => {
    const p = new URLSearchParams();
    if (f.q) p.set('q', f.q); if (f.city) p.set('city', f.city); if (f.category) p.set('category', f.category);
    const s = p.toString();
    navigate(`/salons${s ? `?${s}` : ''}`);
  };
  const categories = useListCategories({ query: { queryKey: getListCategoriesQueryKey() } });
  const images = useQuery({ queryKey: [homepageImagesPath], queryFn: ({ signal }) => getBookingData<HomepagePlacement[]>(homepageImagesPath, signal) });
  const placements = new Map(images.data?.map((photo) => [photo.target, photo]));
  const hero = placements.get('hero');
  const s = summary.data;
  return (
    <>
      <section className="market-hero relative isolate overflow-hidden">
        <img src={hero ? homepageImagesPath + '/' + hero.id : art('hero')}
          alt={hero?.alt ?? ''} fetchPriority="high" className="market-hero-image" />
        <div className="market-hero-inner mx-auto max-w-7xl px-5">
          <div className="relative max-w-[42rem]">
            <p className="market-kicker">Beauty &amp; Wellness in deiner Nähe</p>
            <h1 className="mt-3 max-w-[42rem] font-display text-[clamp(2.6rem,4.5vw,4.25rem)] leading-[.96]">
              Beauty-Services<br />entdecken <span className="market-gold">&amp;</span> buchen
            </h1>
            <p className="mt-4 max-w-md text-base">Dein Marktplatz für Friseure, Beauty, Spa und Wellness – finde die besten Salons, vergleiche Angebote und buche deinen Wunschtermin ganz einfach online.</p>
            <div className="mt-6"><FilterBar value={{ q: '', city: '', category: '' }} cities={s?.cities ?? []} onChange={go} showCategories={false} editorial /></div>
            <ul className="market-benefits">
              <li><CalendarDays aria-hidden />Online buchen<br />rund um die Uhr</li>
              <li><ShieldCheck aria-hidden />Salonprofile<br />&amp; Kundenbewertungen</li>
              <li><Diamond aria-hidden />Vielfältige Services<br />für Beauty &amp; Wellness</li>
            </ul>
          </div>
        </div>
      </section>

      <section id="kategorien" aria-label="Nach Kategorie entdecken" className="mx-auto max-w-7xl scroll-mt-28 px-5 pt-8">
        <h2 className="market-section-title">Entdecke unsere <span>Kategorien</span></h2>
        <p className="market-subtitle">Von Haare bis Wellness – buche deine Lieblings-Beauty-Services in nur wenigen Klicks.</p>
        {categories.isError ? <ErrorState onRetry={() => categories.refetch()} />
          : categories.isPending ? <p role="status" className="text-muted-foreground">Kategorien werden geladen …</p>
          : <ul className="market-category-grid grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
            {featured.flatMap((key) => categories.data.filter(({ slug }) => slug === key)).map(({ slug, name }) => {
              const photo = placements.get('category:' + slug);
              const fallback = art(categoryPhotos[slug] ?? '');
              const Icon = categoryIcons[slug] ?? Sparkles;
              return <li key={slug}>
                <Link href={`/salons?category=${encodeURIComponent(slug)}`} className="market-category group">
                  {(photo || fallback) && <img src={photo ? homepageImagesPath + '/' + photo.id : fallback}
                    alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}
                  <span className="relative flex flex-col items-center gap-2 px-2">
                    <Icon className="size-6" aria-hidden />
                    <span className="text-balance font-display text-lg leading-tight">{slug === "nagelstudio" ? "Nägel" : name}</span>
                  </span>
                </Link>
              </li>;
            })}
          </ul>}
        {!!categories.data?.some(({ slug }) => !featured.includes(slug)) && (
          <details className="market-more">
            <summary>Weitere Kategorien</summary>
            <div className="flex flex-wrap gap-2 py-2">{categories.data.filter(({ slug }) => !featured.includes(slug)).map(({ slug, name }) => (
              <Link className="rounded-full border border-border px-3 py-1" key={slug} href={`/salons?category=${encodeURIComponent(slug)}`}>{name}</Link>
            ))}</div>
          </details>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-5 pt-5">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-display text-3xl sm:text-4xl">Beliebte Salons <span className="market-wine">in deiner Nähe</span></h2>
          <Link href="/salons" data-testid="link-all-salons" className="market-wine inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4">
            Alle Salons anzeigen <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {list.isError ? <ErrorState onRetry={() => list.refetch()} /> : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {list.isLoading ? Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} />)
              : list.data?.slice(0, 4).map((b, i) => <BusinessCard key={b.id} b={b} index={i} editorial />)}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-5 py-4">
        <h2 className="market-section-title">So <span>funktioniert’s</span></h2>
        <p className="market-subtitle">In nur drei Schritten zu deinem nächsten Beauty-Termin.</p>
        <ol className="grid gap-5 md:grid-cols-3">
          {bookingSteps.map(({ Icon, title, description }, index) => (
            <li key={title} className="flex items-center gap-4 py-2">
              <span className="market-step-icon grid size-11 shrink-0 place-items-center rounded-full text-white"><Icon className="size-5" aria-hidden /></span>
              <div><h3 className="font-semibold">{index + 1}. {title}</h3><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-7xl px-5">
        <div className="market-banner relative isolate overflow-hidden rounded-2xl px-6 py-4 text-white sm:px-10">
          <img src={art("banner")} alt="" loading="lazy" className="absolute inset-y-0 right-0 -z-10 h-full w-2/3 object-cover" />
          <p className="text-[11px] uppercase tracking-[.2em]">Mehr als nur ein Termin</p>
          <h2 className="max-w-sm font-display text-3xl sm:text-4xl">Deine Stylist:in. Deine Zeit.</h2>
          <p className="mt-3 max-w-xs text-sm">Wähle gezielt deine Wunschfachkraft und finde einen Termin, der in deinen Alltag passt.</p>
          <Link href="/salons" className="market-banner-link mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold">
            Jetzt Salon finden <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-3">
        <h2 className="market-section-title">Das sagen unsere <span>Kund:innen</span></h2>
        <p className="market-subtitle">Beispielbewertungen aus dem Designentwurf</p>
        <div className="grid gap-3 md:grid-cols-3">{testimonials.map(({ photo, name, text }) => (
          <figure key={name} className="flex gap-3 rounded-xl bg-secondary/40 p-3 text-sm">
            <img src={art(photo)} alt="" loading="lazy" className="size-14 shrink-0 rounded-full object-cover" />
            <div><blockquote>„{text}“</blockquote><figcaption className="mt-1"><span className="market-gold" aria-label="5 Sterne">★★★★★</span><br />{name}</figcaption></div>
          </figure>
        ))}</div>
      </section>
      {summary.isError && <div className="mx-auto max-w-7xl px-5 pt-5">
        <button className="text-sm underline" onClick={() => summary.refetch()} data-testid="button-retry-summary">Städte erneut laden</button>
      </div>}
    </>
  );
}
