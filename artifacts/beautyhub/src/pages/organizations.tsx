import { useLanguage } from '@/lib/language';
import { Link } from 'wouter';
import { ArrowUpRight, MapPin } from 'lucide-react';
import {
  useListMyOrganizations, getListMyOrganizationsQueryKey,
} from '@workspace/api-client-react';
import { EmptyNote } from '@/components/forms';
import { ErrorState } from '@/components/site';
import { roleLabel, statusLabel } from '@/lib/api';

export default function OrganizationsPage() {
  const { t } = useLanguage();
  const orgs = useListMyOrganizations({ query: { queryKey: getListMyOrganizationsQueryKey() } });
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10">
      <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground rise">Betriebsverwaltung</p>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="mt-2 font-display text-5xl sm:text-6xl rise">Meine <span className="italic text-primary">Betriebe</span></h1>
      </div>
      <div className="mt-8">
        {orgs.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-36 animate-pulse rounded-[1.4rem] bg-muted" />)}</div>
        ) : orgs.isError ? <ErrorState onRetry={() => orgs.refetch()} /> : !orgs.data?.length ? (
          <EmptyNote title={t("Kein aktiver Betriebszugang", "No active business access")} action={<Link className="underline" href="/fuer-unternehmen">{t("Für Unternehmen", "For Businesses")}</Link>}>{t("Hier erscheinen freigegebene Betriebe mit deiner aktiven Mitgliedschaft.", "Approved businesses with your active membership appear here.")}</EmptyNote>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {orgs.data.map((o, i) => (
              <li key={o.id} className="rise" style={{ animationDelay: `${i * 60}ms` }}>
                <Link href={`/unternehmen/${o.id}`} className="group block rounded-[1.4rem] border border-card-border bg-card p-6 transition-all hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-28px_hsl(332_45%_26%/.5)]" data-testid={`card-organization-${o.id}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{roleLabel[o.role] ?? o.role}</p>
                      <h2 className="mt-1 font-display text-3xl" data-testid={`text-organization-name-${o.id}`}>{o.name}</h2>
                    </div>
                    <ArrowUpRight className="h-5 w-5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <div className="mt-5 flex flex-wrap gap-2 text-xs">
                    <span className={`rounded-full px-2.5 py-1 ${o.published ? 'bg-primary text-primary-foreground' : 'border border-border'}`}>{o.published ? 'veröffentlicht' : 'Entwurf'}</span>
                    <span className="rounded-full border border-border px-2.5 py-1">{statusLabel[o.status] ?? o.status}</span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1"><MapPin className="h-3 w-3" />{o.locationCount} {o.locationCount === 1 ? 'Standort' : 'Standorte'}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
