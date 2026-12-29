import { useQuery } from '@tanstack/react-query';
import { useParams } from 'wouter';
import { UserRound } from 'lucide-react';
import { Panel } from '@/components/forms';
import { getBookingData } from '@/lib/booking';
import { useLanguage } from '@/lib/language';
import { statusOf } from '@/lib/api';

export default function CustomerPublicProfile() {
  const { t } = useLanguage();
  const { id = '' } = useParams<{ id: string }>();
  const path = '/api/customer-profiles/' + encodeURIComponent(id);
  const query = useQuery({ queryKey: [path], retry: false, refetchOnWindowFocus: 'always',
    queryFn: ({ signal }) => getBookingData<{ displayName: string; hasPhoto: boolean; badges: { name: string; kind: 'vip' | 'regular' | 'club'; label?: string }[] }>(path, signal) });
  const profile = query.data;
  return <main className="mx-auto max-w-3xl space-y-6 px-5 py-10">
    {query.isPending ? <p role="status">{t('Profil wird geladen …', 'Loading profile…')}</p> : query.isError ?
      <Panel title={statusOf(query.error) === 404 ? t('Profil nicht verfügbar', 'Profile unavailable') :
        t('Profil konnte nicht geladen werden', 'Profile could not be loaded')}><span /></Panel> :
      profile && <>
        <header className="flex flex-wrap items-center gap-4">
          {profile.hasPhoto ? <img src={path + '/photo'} alt="" className="h-24 w-24 rounded-full object-cover" data-testid="public-profile-photo" />
            : <span aria-hidden className="grid h-24 w-24 place-items-center rounded-full bg-secondary"><UserRound /></span>}
          <h1 className="break-all font-display text-4xl">{profile.displayName}</h1>
        </header>
        {!!profile.badges.length && <Panel title={t('Badges', 'Badges')}>
          <ul className="flex flex-wrap gap-2">
            {profile.badges.map(({ name, kind, label }, index) => <li key={index} className="rounded-full border px-3 py-1 text-sm">
              <strong>{kind === 'club' ? label : kind === 'vip' ? 'VIP' : t('Stammkund:in', 'Regular customer')}</strong> · {name}
            </li>)}
          </ul>
        </Panel>}
      </>}
  </main>;
}
