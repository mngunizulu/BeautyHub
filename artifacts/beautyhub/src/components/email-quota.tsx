import { useQuery } from '@tanstack/react-query';
import { Panel } from '@/components/forms';
import { getBookingData } from '@/lib/booking';

export type EmailQuota = { limit: number | null; used: number; remaining: number | null;
  addonUnits: number; essential: number; optional: number; essentialOverage: number; periodEndsAt: string };
export function useEmailQuota(organizationId: string) {
  const path = '/api/organizations/' + organizationId + '/email-quota';
  return useQuery({ queryKey: [path], queryFn: ({ signal }) => getBookingData<EmailQuota>(path, signal),
    refetchOnWindowFocus: 'always', refetchInterval: 30000 });
}

export function EmailQuotaPanel({ organizationId }: { organizationId: string }) {
  const query = useEmailQuota(organizationId);
  const quota = query.data;
  return <Panel title="E-Mail-Kontingent">
    {query.isPending && <p role="status">Verbrauch wird geladen …</p>}
    {query.isError && <button type="button" className="underline" onClick={() => query.refetch()}>Verbrauch erneut laden</button>}
    {quota && <div className="space-y-2 text-sm">
      <p><strong>{quota.used.toLocaleString('de-DE')}</strong>{quota.limit === null ? ' E-Mails erfasst · Kontingent nach Vereinbarung'
        : ' von ' + quota.limit.toLocaleString('de-DE') + ' E-Mails erfasst'}</p>
      {quota.remaining !== null && <p>{quota.remaining.toLocaleString('de-DE')} frei bis {new Intl.DateTimeFormat('de-DE', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin',
      }).format(new Date(quota.periodEndsAt))}.</p>}
      {!!quota.addonUnits && <p>{quota.addonUnits.toLocaleString('de-DE')} E-Mails aus Zusatzkontingenten</p>}
      <p>{quota.essential} Buchungs- und System-E-Mails · {quota.optional} optionale E-Mails</p>
      {quota.limit !== null && quota.used >= Math.ceil(quota.limit * 0.8) && <p role="status">{quota.remaining === 0
        ? 'Kontingent ausgeschöpft. Marketing pausiert. Buchungsbestätigungen, Umbuchungen und Stornos werden weiterhin versendet.'
        : 'Mindestens 80 % des E-Mail-Kontingents sind verbraucht.'}</p>}
      {!!quota.essentialOverage && <p>{quota.essentialOverage} Buchungs-E-Mails über dem Kontingent.</p>}
    </div>}
  </Panel>;
}
