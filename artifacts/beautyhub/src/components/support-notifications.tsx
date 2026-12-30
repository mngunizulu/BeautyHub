import { Bell } from 'lucide-react';
import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { getBookingData } from '@/lib/booking';
import { useLanguage } from '@/lib/language';

export function SupportNotifications() {
  const { isSignedIn, userId } = useAuth();
  const { t } = useLanguage();
  const unread = useQuery({
    queryKey: ['/api/me/support-cases/unread', userId], enabled: !!isSignedIn,
    queryFn: ({ signal }) => getBookingData<{ cases: { id: string }[]; hasMore: boolean }>('/api/me/support-cases/unread', signal),
    refetchInterval: 30000, retry: false,
  });
  const first = unread.data?.cases[0];
  const count = unread.data?.cases.length ?? 0;
  if (!isSignedIn) return null;
  return <Link href={first ? '/konto/support?anfrage=' + first.id : '/konto/support'} className="relative inline-flex items-center gap-1 rounded-full p-2"
    aria-label={count ? t('Ungelesene Supportantworten', 'Unread support replies') : t('Meine Supportanfragen', 'My support requests')}>
    <Bell className="size-5" aria-hidden />
    {count > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{count}{unread.data?.hasMore && '+'}</span>}
  </Link>;
}
