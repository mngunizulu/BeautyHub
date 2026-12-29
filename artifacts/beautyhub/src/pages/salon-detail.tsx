import { useLanguage } from '@/lib/language';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'wouter';
import { ArrowLeft, CalendarX2, Clock, MapPin } from 'lucide-react';
import { useGetBusiness, getGetBusinessQueryKey, getGetPublicGalleryImageUrl } from '@workspace/api-client-react';
import { PublicBookingBundles } from '@/components/booking-bundles';
import { SalonPackageOffers } from '@/components/service-packages';
import type { BookingCartBundle } from '@/lib/booking';
import { SalonBooking } from '@/components/booking';
import { PublicGallery } from '@/components/gallery';
import { PublicReviews, ReviewSummary } from '@/components/public-reviews';
import { FavoriteButton } from '@/components/favorites';
import { DemoBadge, ErrorState } from '@/components/site';
import { dayLabel, formatCents, formatDuration, imageFor } from '@/lib/format';

export default function SalonDetail() {
  const { t } = useLanguage();
  const { slug = '' } = useParams<{ slug: string }>();
  const q = useGetBusiness(slug, { query: { enabled: !!slug, queryKey: getGetBusinessQueryKey(slug), retry: (n, e) => (e as { status?: number })?.status !== 404 && n < 2 } });
  const b = q.data;
  const [selectedGroup, setSelectedGroup] = useState<{ slug: string; name: string | null }>();
  const groups = [...new Set(b?.services.map((service) => service.groupName ?? null))];
  const group = selectedGroup?.slug === slug ? selectedGroup.name : undefined;
  const visibleServices = b?.services.filter((service) => group === undefined || (service.groupName ?? null) === group);
  const [cart, setCart] = useState<{ slug: string; bundle: BookingCartBundle }>();
  const bookingSection = useRef<HTMLDivElement>(null);
  const loadedSlug = b?.slug;
  useEffect(() => {
    if (loadedSlug === slug && window.location.hash === '#salon-booking') {
      bookingSection.current?.focus({ preventScroll: true });
      bookingSection.current?.scrollIntoView({ block: 'start' });
    }
  }, [loadedSlug, slug]);
  const address = b ? [b.address, b.addressExtra, [b.postalCode, b.city].filter(Boolean).join(' '), b.country].filter(Boolean).join(', ') : '';
  const mapUrl = b && b.latitude != null && b.longitude != null
    ? `https://www.openstreetmap.org/?mlat=${b.latitude}&mlon=${b.longitude}#map=17/${b.latitude}/${b.longitude}`
    : `https://www.openstreetmap.org/search?query=${encodeURIComponent(address)}`;
  const notFound = (q.error as { status?: number } | null)?.status === 404;

  return (
    <div className="mx-auto max-w-7xl px-5 pt-8">
      <Link href="/salons" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary" data-testid="link-back"><ArrowLeft className="h-4 w-4" /> {t("Zurück zur Übersicht", "Back to results")}</Link>
      {q.isLoading ? (
        <div className="mt-6 grid gap-8 md:grid-cols-2" aria-busy="true"><div className="aspect-[4/3] animate-pulse rounded-[1.5rem] bg-muted" /><div className="space-y-4"><div className="h-12 w-2/3 animate-pulse rounded bg-muted" /><div className="h-24 animate-pulse rounded bg-muted" /></div></div>
      ) : notFound ? (
        <div className="mt-10 text-center"><p className="font-display text-4xl">{t("Diesen Salon gibt es nicht.", "This business could not be found.")}</p><p className="mt-2 text-muted-foreground">{t("Vielleicht wurde der Link falsch kopiert.", "Check the link and try again.")}</p></div>
      ) : q.isError || !b ? <div className="mt-8"><ErrorState onRetry={() => q.refetch()} /></div> : (
        <>
          <section className="mt-6 market-profile-hero grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] rise">
            <div className="overflow-hidden rounded-[1.5rem] border border-border"><img src={b.coverPhotoId ? getGetPublicGalleryImageUrl(b.coverPhotoId) : imageFor(b.imageKey)} alt={b.coverPhotoAlt ?? `Atmosphäre bei ${b.name}`} className="aspect-[4/3] h-full max-h-[450px] w-full object-cover" /></div>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {b.isDemo && <DemoBadge />}
              <p className="mt-5 font-mono text-xs uppercase tracking-wider text-muted-foreground">{b.categoryName}</p>
              {b.logoUrl?.startsWith('https://') && <img src={b.logoUrl} alt="" referrerPolicy="no-referrer" className="mt-3 size-16 rounded-xl object-contain" />}
              <h1 className="mt-1 font-display text-4xl sm:text-6xl" data-testid="text-business-name">{b.name}</h1>
              <p className="mt-2 text-sm"><ReviewSummary summary={b.reviewSummary} /></p>
              {b.verified && <p className="mt-2 text-sm font-medium text-primary">{t("Verifizierter Betrieb", "Verified business")}</p>}
              <p className="mt-4 text-lg text-muted-foreground">{b.description}</p>
              <p className="mt-5 flex items-start gap-2"><MapPin className="mt-1 h-4 w-4 shrink-0 text-accent" /><span data-testid="text-address">{b.address}<br />{b.addressExtra && <>{b.addressExtra}<br /></>}{b.postalCode} {b.city} · {b.district}</span></p>
              {!b.isDemo && <div className="my-4 flex flex-wrap gap-4 text-sm">
                {b.phone && <a className="underline" href={`tel:${b.phone.replace(/[^+0-9]/g, '')}`}>{b.phone}</a>}
                {b.website && /^https?:\/\//i.test(b.website) && <a className="underline" href={b.website} target="_blank" rel="noreferrer">Website</a>}
                {b.socialUrl?.startsWith('https://') && <a className="underline" href={b.socialUrl} target="_blank" rel="noreferrer">Social Media</a>}
                <a className="underline" href={mapUrl} target="_blank" rel="noreferrer">{t("Auf der Karte ansehen", "View on map")}</a>
              </div>}
              {b.services.some((service) => service.onlineBooking) && <a href="#salon-booking" className="market-primary mb-4 mr-4 inline-block rounded-full px-5 py-2.5 text-sm font-semibold">{t("Termin buchen", "Book an appointment")}</a>}
              <FavoriteButton id={b.id} slug={b.slug} />
              {!b.services.some((service) => service.onlineBooking) && <div className="mt-6 rounded-2xl border border-accent/50 bg-accent/15 p-5" data-testid="text-booking-notice">
                <p className="flex items-center gap-2 font-semibold"><CalendarX2 className="h-4 w-4" /> Online-Buchung noch nicht verfügbar</p>
                <p className="mt-1 text-sm text-muted-foreground">Dieser Salon bietet aktuell keine Online-Termine an. {b.isDemo ? 'Dieser Betrieb ist ein synthetischer Datensatz für die Entwicklung — bitte nicht anrufen oder vorbeigehen.' : 'Bis dahin wende dich bitte direkt an den Betrieb.'}</p>
                <button disabled className="mt-4 cursor-not-allowed rounded-full border border-border bg-card px-5 py-2.5 text-sm opacity-60" data-testid="button-book-disabled">{t("Termin buchen", "Book an appointment")}</button>
              </div>}
            </div>
          </section>
          <section className="mt-16 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <div>
              <h2 className="font-display text-3xl">{t("Leistungen", "Services")} <span className="font-mono text-sm text-muted-foreground">({b.services.length})</span></h2>
              {groups.length > 1 && <div role="group" aria-label={t("Leistungsgruppen", "Service groups")} className="mt-4 flex flex-wrap gap-2">
                {[undefined, ...groups].map((name) => <button key={JSON.stringify([name === undefined, name])}
                  type="button" className="rounded-full border px-3 py-1 aria-pressed:bg-secondary" aria-pressed={group === name}
                  onClick={() => setSelectedGroup(name === undefined ? undefined : { slug, name })}>
                  {name === undefined ? t("Alle", "All") : name ?? t("Ohne Gruppe", "Ungrouped")}
                </button>)}
              </div>}
              {b.services.length === 0 ? <p className="mt-4 text-muted-foreground">{t("Noch keine Leistungen hinterlegt.", "No services listed yet.")}</p> : (
                <ul className="mt-4 divide-y divide-dashed divide-border border-y border-border">
                  {visibleServices?.map((s) => (
                    <li key={s.id} className="group flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-4 sm:flex-nowrap transition-colors hover:bg-secondary/50 sm:px-3" data-testid={`row-service-${s.id}`}>
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        {s.photoId && <img src={getGetPublicGalleryImageUrl(s.photoId)} alt={s.photoAlt ?? ''} loading="lazy" className="mb-2 aspect-video w-32 rounded-lg object-cover" />}
                        <p className="font-semibold">{s.name}</p><p className="mt-1 text-sm text-muted-foreground">{s.description}</p>
                        <p className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground"><Clock className="h-3 w-3" />{formatDuration(s.durationMinutes)}</p>
                          {!!s.variants?.length && <ul className="mt-3 space-y-1 text-sm">
                            {s.variants.map((variant) => (
                              <li key={variant.id}>
                                {variant.name} · {variant.isAddOn ? '+' : ''}{formatDuration(variant.durationMinutes)} · {variant.isAddOn ? '+' : ''}{formatCents(variant.priceCents)}
                              </li>
                            ))}
                          </ul>}
                        </div>
                      <p className="shrink-0 whitespace-nowrap font-display text-2xl text-primary transition-transform group-hover:-translate-x-1">{formatCents(s.priceCents)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <aside className="market-detail-card h-fit rounded-[1.5rem] p-7 lg:sticky lg:top-28">
              <h2 className="font-display text-2xl">{t("Öffnungszeiten", "Opening hours")}</h2>
              <p className="mt-1 font-mono text-[11px] opacity-60">Zeitzone {b.timezone}</p>
              {b.openingHours.length === 0 ? <p className="mt-4 text-sm opacity-80">{t("Keine Angaben.", "No hours listed.")}</p> : (
                <dl className="mt-5 space-y-2.5 text-sm">
                  {b.openingHours.map((h, i) => (
                    <div key={i} className="flex justify-between border-b border-border pb-2"><dt>{dayLabel(h.day)}</dt><dd className="font-mono">{h.opens}–{h.closes}</dd></div>
                  ))}
                </dl>
              )}
            </aside>
          </section>
          <div ref={bookingSection} id="salon-booking" tabIndex={-1} className="mt-8 scroll-mt-24"><SalonBooking key={b.slug} business={b} bundle={cart?.slug === b.slug ? cart.bundle : undefined}
            removeBundle={() => setCart(undefined)} /></div>
          <PublicBookingBundles key={b.slug} slug={b.slug} onSelect={(bundle) => {
            setCart({ slug: b.slug, bundle });
            bookingSection.current?.focus({ preventScroll: true });
            bookingSection.current?.scrollIntoView({ block: 'start' });
          }} />
          <SalonPackageOffers slug={b.slug} />
          <PublicGallery slug={b.slug} />
          <PublicReviews slug={b.slug} />
          {!!b.staff?.length && (
            <section className="mt-10" aria-labelledby="salon-team">
              <h2 id="salon-team" className="font-display text-3xl">{t("Unser Team", "Our team")}</h2>
              <ul className="mt-4 flex flex-wrap gap-3">
                {b.staff.map((member) => (
                  <li key={member.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 [overflow-wrap:anywhere]">
                    {member.photoUrl && <img src={member.photoUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-12 w-12 rounded-full object-cover" />}
                    <div><p>{member.name}</p>{member.title && <p className="text-sm text-muted-foreground">{member.title}</p>}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
