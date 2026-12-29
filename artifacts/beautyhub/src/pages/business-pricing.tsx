import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { ErrorState } from '@/components/site';
import { getBookingData } from '@/lib/booking';
import { formatCents } from '@/lib/format';
import { useLanguage } from '@/lib/language';

const features = [
  ['marketingCampaigns', 'Marketingkampagnen', 'Marketing campaigns'],
  ['loyaltyProgram', 'Treueprogramm', 'Loyalty program'],
  ['staffAnalytics', 'Mitarbeitendenauswertung', 'Staff analytics'],
  ['multiLocationAnalytics', 'Filialvergleich', 'Branch comparison'],
  ['advancedCrmFilters', 'Erweiterte Kundenfilter', 'Advanced customer filters'],
  ['staffCrmDelegation', 'Delegierter Kundenkartei-Zugriff', 'Delegated CRM access'],
  ['advancedExports', 'Erweiterte Berichts-Exporte', 'Advanced report exports'],
] as const;

type Plan = {
  code: string; name: string; monthlyCents: number | null; locationLimit: number | null; trialDays: number;
  enabled: string[]; profileLimit: number | null; emailLimit: number | null;
};

export default function BusinessPricing() {
  const { t, language } = useLanguage();
  const demo = useQuery({ queryKey: ['public-demo'], queryFn: ({ signal }) => getBookingData<{ days: number }>('/api/business-plans/demo', signal) });
  const plans = useQuery({ queryKey: ['public-business-plans'], queryFn: ({ signal }) => getBookingData<Plan[]>('/api/business-plans', signal) });
  return <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
    <h1 className="font-display text-4xl">{t('Preise und Pakete', 'Pricing and plans')}</h1>
    <p className="mt-3">{t('Alle Tarife umfassen Betriebsprofil, Leistungsübersicht, Team und Terminkalender.', 'All plans include a business profile, service catalogue, team and appointment calendar.')}</p>
    {plans.isPending && <p role="status">{t('Tarife werden geladen …', 'Loading plans…')}</p>}
    {plans.isError && <ErrorState title={t('Tarife konnten nicht geladen werden.', 'Could not load plans.')} onRetry={() => plans.refetch()} />}
    <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {demo.data && <section className="rounded-2xl border border-border p-5">
        <h2 className="font-display text-2xl">Demo</h2>
        <p className="mt-2 font-semibold">0 € · {demo.data.days} {t('Tage', 'days')}</p>
        <p>{t('Nach Freigabe. Endet automatisch.', 'Starts after approval. Ends automatically.')}</p>
        <Link href="/fuer-unternehmen?tarif=demo" className="mt-2 inline-block underline">{t('Demo beantragen', 'Apply for a demo')}</Link>
      </section>}
      {plans.data?.map((plan) => <section key={plan.code} className="min-w-0 rounded-2xl border border-border p-5">
        <h2 className="font-display text-2xl">{plan.name}</h2>
        <p className="mt-2 font-semibold">{plan.monthlyCents === null ? t('Individuelles Angebot', 'Custom quote')
          : formatCents(plan.monthlyCents, language) + ' / ' + t('30 Tage', '30 days')}</p>
        <p>{plan.locationLimit === null ? t('Standortzahl nach Vereinbarung', 'Location count by agreement')
          : t('Standortlimit', 'Location limit') + ' ' + plan.locationLimit}</p>
        <p>{plan.profileLimit === null
          ? plan.code === 'enterprise' ? t('Profile nach Vereinbarung', 'Profiles by agreement') : t('Unbegrenzte Mitarbeitendenprofile', 'Unlimited staff profiles')
          : plan.profileLimit + ' ' + t('Mitarbeitendenprofile', 'staff profiles')}</p>
        <p>{plan.emailLimit === null ? t('E-Mails nach Vereinbarung', 'Email allowance by agreement')
          : plan.emailLimit.toLocaleString(language) + ' ' + t('E-Mails pro Abrechnungsmonat', 'emails per billing month')}</p>
        <p>{t('Bis zu 6 Foto-Uploads je Standort, davon bis zu 4 öffentlich in der Galerie', 'Up to 6 photo uploads per location, with up to 4 in the public gallery')}</p>
        {plan.trialDays > 0 && <p>{plan.trialDays} {t('Tage Testphase bei Berechtigung', 'trial days if eligible')}</p>}
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm">
          {features.filter(([key]) => plan.enabled.includes(key)).map(([key, de, en]) => <li key={key}>{t(de, en)}</li>)}
        </ul>
      </section>)}
    </div>
    <Link href="/fuer-unternehmen" className="mt-6 inline-block underline">{t('Betriebsantrag stellen', 'Apply for a business account')}</Link>
  </main>;
}
