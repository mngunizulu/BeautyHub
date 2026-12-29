import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { homepageImagesPath, type HomepagePlacement, type HomepageSlide } from '@/lib/homepage-images';
import { useLanguage } from '@/lib/language';

export function HomepageBanner({ slides, fallback, hero }: { slides: HomepageSlide[]; fallback?: string; hero?: HomepagePlacement }) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [loaded, setLoaded] = useState('');
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => { if (event.matches) setPaused(true); };
    preference.addEventListener('change', onChange);
    return () => preference.removeEventListener('change', onChange);
  }, []);
  const rotation = slides.filter(({ id }) => id !== hero?.id);
  const available = rotation.filter(({ id }) => !failed.includes(id) && !(id === 'main' && hero && failed.includes(hero.id)));
  const position = index % Math.max(available.length, 1);
  const slide = available[position];
  const photo = slide?.id === 'main' ? hero : slide ?? (hero && !failed.includes(hero.id) ? hero : undefined);
  const length = available.length;
  useEffect(() => {
    if (!slide || paused || length < 2 || loaded !== slide.id) return;
    const timeout = window.setTimeout(() => setIndex(position + 1), slide.durationSeconds * 1000);
    return () => window.clearTimeout(timeout);
  }, [slide?.id, slide?.durationSeconds, paused, loaded, length, position, slide]);
  const move = (offset: number) => {
    setPaused(true);
    setIndex((position + offset + length) % length);
  };
  return <>
    <img key={photo?.id ?? 'default'} src={photo ? homepageImagesPath + '/' + photo.id : fallback}
      alt={photo?.alt ?? slide?.alt ?? ''} fetchPriority={position === 0 ? 'high' : 'auto'} className="market-hero-image"
      data-testid="homepage-banner-image" onLoad={() => setLoaded(slide?.id ?? photo?.id ?? '')}
      onError={() => { const id = slide?.id ?? photo?.id; if (id) setFailed((ids) => [...ids, id]); }} />
    {length > 1 && <div role="group" aria-label={t('Bannersteuerung', 'Banner controls')}
      className="absolute bottom-3 right-4 z-10 flex items-center gap-1 rounded-full bg-background/95 p-1 text-foreground shadow-sm">
      <button type="button" className="rounded-full p-2" onClick={() => move(-1)} aria-label={t('Vorheriges Bannerbild', 'Previous banner image')}><ChevronLeft size={16} aria-hidden /></button>
      <button type="button" className="rounded-full p-2" onClick={() => setPaused(!paused)}
        aria-label={paused ? t('Bannerrotation starten', 'Play banner rotation') : t('Bannerrotation pausieren', 'Pause banner rotation')}>
        {paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
      </button>
      <button type="button" className="rounded-full p-2" onClick={() => move(1)} aria-label={t('Nächstes Bannerbild', 'Next banner image')}><ChevronRight size={16} aria-hidden /></button>
    </div>}
  </>;
}
