import { useAuth } from '@clerk/react';
import { useQuery } from '@tanstack/react-query';
import { getBookingData } from '@/lib/booking';

export function useAccountDomain() {
  const { userId } = useAuth();
  return useQuery({ queryKey: ['account-domain', userId], enabled: !!userId,
    queryFn: ({ signal }) => getBookingData<{ domain: 'consumer' | 'business' | null }>('/api/me/account-domain', signal) });
}
