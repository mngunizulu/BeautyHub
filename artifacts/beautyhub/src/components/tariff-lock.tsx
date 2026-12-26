import { createContext, useContext, type ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { Link } from 'wouter';
import { formatCents } from '@/lib/format';

export type WorkspaceTariff = {
  entitlements: Record<string, 'included' | 'legacy' | 'upgrade'>;
  profileCount: number; profileLimit: number | null;
  locationCount: number; locationLimit: number | null;
  plans: { code: string; name: string; monthlyCents: number; enabled: string[];
    profileLimit: number | null; locationLimit: number; upgrade: boolean }[];
};
const Context = createContext<{ tariff?: WorkspaceTariff; organizationId: string; owner: boolean } | null>(null);
export const TariffProvider = Context.Provider;

export function useWorkspaceTariff() {
  return useContext(Context)?.tariff;
}

export function TariffLock({ feature, label, limit }: { feature?: string; label: string; limit?: 'profile' | 'location' }) {
  const view = useContext(Context);
  const tariff = view?.tariff;
  const next = tariff?.plans.find((plan) => plan.upgrade && (limit === 'profile'
    ? plan.profileLimit === null || plan.profileLimit > tariff.profileCount
    : limit === 'location' ? plan.code === 'enterprise' || plan.locationLimit > tariff.locationCount
      : !!feature && plan.enabled.includes(feature)));
  return <details className="rounded-lg border border-border px-3 py-2 text-sm">
    <summary className="cursor-pointer font-medium"><Lock aria-hidden className="mr-1 inline size-4" />{label}<span className="sr-only"> – gesperrt</span></summary>
    {next ? <p className="mt-2">Verfügbar mit <strong>{next.name}</strong>{next.code === 'enterprise'
      ? ' auf Anfrage' : ' für ' + formatCents(next.monthlyCents) + ' pro Monat'}.</p>
      : <p className="mt-2">Diese Funktion ist im aktuellen Tarif nicht freigeschaltet.</p>}
    <Link className="mt-1 inline-block underline" href={view?.owner ? '/unternehmen/' + view.organizationId + '?bereich=organisation' : '/preise'}>Tarife ansehen</Link>
  </details>;
}

export function TariffFeature({ feature, label, children }: { feature: string; label: string; children?: ReactNode }) {
  const view = useContext(Context);
  if (!view) return children;
  if (!view.tariff) return null;
  return view.tariff.entitlements[feature] === 'upgrade' ? <TariffLock feature={feature} label={label} /> : children;
}
