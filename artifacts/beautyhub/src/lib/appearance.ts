import { useQuery } from '@tanstack/react-query';
import { getBookingData } from '@/lib/booking';

export type Palette = 'classic' | 'cobalt';
export type Appearance = { palette: Palette };
export const appearanceKey = ['/api/marketplace/appearance'] as const;

export const useAppearance = () => useQuery({
  queryKey: appearanceKey,
  queryFn: ({ signal }) => getBookingData<Appearance>(appearanceKey[0], signal),
  refetchOnWindowFocus: true,
});
