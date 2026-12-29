import mainImage from '@/assets/theme-4/hero.webp';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import type { HomepageSlide } from '@/lib/homepage-images';

type Photo = { id: string; alt: string };
type Draft = { id: string; durationSeconds: number };

export function HomepageBannerEditor({ photos, slides, endpoint, refresh, heroId }: {
  photos: Photo[]; slides: HomepageSlide[]; endpoint: string; heroId?: string; refresh: () => Promise<unknown>;
}) {
  const [draft, setDraft] = useState<Draft[]>();
  const [picked, setPicked] = useState('');
  const rows = (draft ?? slides).filter(({ id }) => id === 'main' || (id !== heroId && photos.some((photo) => photo.id === id)));
  const available = photos.filter(({ id }) => id !== heroId && !rows.some((row) => row.id === id));
  const save = useMutation({
    mutationFn: () => sendBookingData(endpoint + '/banner', { slides: rows.map(({ id, durationSeconds }) => ({ id, durationSeconds })) }, 'PUT'),
    onSuccess: async () => { await refresh(); setDraft(undefined); },
  });
  const change = (rows: Draft[]) => { save.reset(); setDraft(rows); };
  const reorder = (from: number, to: number) => {
    const next = [...rows];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    change(next);
  };
  const valid = rows.every(({ durationSeconds }) => Number.isInteger(durationSeconds) && durationSeconds >= 3 && durationSeconds <= 60);
  return <section className="mobile-workflow-panel min-w-0 space-y-4 rounded-xl border p-4" aria-label="Bannerrotation">
    <h2 className="font-display text-2xl">Bannerrotation</h2>
    <p className="text-sm">Das Hauptbild und bis zu acht weitere Bilder. Die Startseite beginnt mit dem ersten Bild.</p>
    <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
      <label className="grid min-w-0 grid-cols-1 gap-1 text-sm">Bannerbild auswählen
        <select className={inputCls} value={picked} disabled={save.isPending || rows.length >= 9}
          onChange={(event) => setPicked(event.target.value)}>
          <option value="">Foto auswählen</option>
          {available.map(({ id, alt }) => <option key={id} value={id}>{alt}</option>)}
        </select>
      </label>
      <PrimaryButton type="button" testId="add-banner-slide" disabled={!available.some(({ id }) => id === picked) || save.isPending || rows.length >= 9}
        onClick={() => { change([...rows, { id: picked, durationSeconds: 6 }]); setPicked(''); }}>Bild hinzufügen</PrimaryButton>
    </div>
    <ol aria-label="Banner-Reihenfolge und Vorschau" className="grid grid-cols-1 gap-3">
      {rows.map(({ id, durationSeconds }, index) => {
        const name = id === 'main' ? 'Bookity-Hauptbild' : photos.find((photo) => photo.id === id)?.alt;
        return <li className="grid min-w-0 grid-cols-1 items-start gap-3 rounded-lg border p-3 sm:grid-cols-[7rem_minmax(0,1fr)]" key={id}>
          <img src={id === 'main' ? (heroId ? endpoint + '/' + heroId : mainImage) : endpoint + '/' + id} alt="" className="aspect-video w-full rounded object-cover" loading="lazy" />
          <div className="grid min-w-0 gap-2">
            <p className="font-medium [overflow-wrap:anywhere]">{index + 1}. {name}</p>
            <label className="grid min-w-0 max-w-56 gap-1 text-sm">Anzeigedauer in Sekunden
              <input type="number" min={3} max={60} step={1} className={inputCls} value={Number.isFinite(durationSeconds) ? durationSeconds : ''}
                disabled={save.isPending} onChange={(event) => change(rows.map((item) =>
                  item.id === id ? { id, durationSeconds: event.target.valueAsNumber } : item))} />
            </label>
            <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-lg border px-3 text-left text-sm disabled:opacity-40" disabled={index === 0 || save.isPending}
              onClick={() => reorder(index, index - 1)}>Nach oben</button>
            <button type="button" className="min-h-11 rounded-lg border px-3 text-left text-sm disabled:opacity-40" disabled={index === rows.length - 1 || save.isPending}
              onClick={() => reorder(index, index + 1)}>Nach unten</button>
            <button type="button" className="min-h-11 text-left text-sm underline disabled:opacity-40" disabled={save.isPending || id === 'main'}
              onClick={() => change(rows.filter((item) => item.id !== id))}>Aus Rotation entfernen</button>
            </div>
          </div>
        </li>;
      })}
    </ol>
    <PrimaryButton type="button" testId="save-banner-rotation" pending={save.isPending} disabled={!draft || !valid}
      onClick={() => save.mutate()}>Bannerrotation speichern</PrimaryButton>
    <FormStatus error={save.error ? errorText(save.error) : null} success={save.isSuccess ? 'Bannerrotation gespeichert.' : null} />
  </section>;
}
