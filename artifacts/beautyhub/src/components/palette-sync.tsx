import { useLayoutEffect } from 'react';
import { useAppearance } from '@/lib/appearance';

export function PaletteSync() {
  const { data } = useAppearance();
  const palette = data?.palette ?? 'classic';
  useLayoutEffect(() => {
    document.documentElement.dataset.palette = palette;
    return () => { delete document.documentElement.dataset.palette; };
  }, [palette]);
  return null;
}

