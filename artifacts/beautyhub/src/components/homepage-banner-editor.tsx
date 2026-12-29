import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FormStatus, PrimaryButton, inputCls } from '@/components/forms';
import { sendBookingData } from '@/lib/booking';
import { errorText } from '@/lib/api';
import type { HomepageSlide } from '@/lib/homepage-images';

type Photo = { id: string; alt: string };
type Draft = { id: string; durationSeconds: number };

export function HomepageBannerEditor({ photos, slides, endpoint, refresh }: {
  photos: Photo[]; slides: HomepageSlide[]; endpoint: string; refresh: () => Promise<unknown>;
}) {
  const [draft, setDraft] = useState<Draft[]>();
  const [picked, setPicked] = useState('');
  const rows = (draft ?? slides).filter(({ id }) => photos.some((photo) => photo.id === id));
  const available = photos.filter(({ id }) => !rows.some((row) => row.id === id));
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
  return <section className="space-y-4 rounded-xl border p-4" aria-label="Bannerrotation">
    <h2 className="font-display text-2xl">Bannerrotation</h2>
    <p className="text-sm">Bis zu acht Bilder. Die Startseite beginnt mit dem ersten Bild. Bei leerer Liste erscheint das bisherige Hauptbild.</p>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm">Bannerbild auswählen
        <select className={inputCls} value={picked} disabled={save.isPending || rows.length >= 8}
          onChange={(event) => setPicked(event.target.value)}>
          <option value="">Foto auswählen</option>
          {available.map(({ id, alt }) => <option key={id} value={id}>{alt}</option>)}
        </select>
      </label>
      <PrimaryButton type="button" testId="add-banner-slide" disabled={!available.some(({ id }) => id === picked) || save.isPending || rows.length >= 8}
        onClick={() => { change([...rows, { id: picked, durationSeconds: 6 }]); setPicked(''); }}>Bild hinzufügen</PrimaryButton>
    </div>
    <ol aria-label="Banner-Reihenfolge und Vorschau" className="grid gap-3">
      {rows.map(({ id, durationSeconds }, index) => {
        const name = photos.find((photo) => photo.id === id)?.alt;
        return <li className="grid items-center gap-3 rounded-lg border p-3 sm:grid-cols-[7rem_1fr]" key={id}>
          <img src={endpoint + '/' + id} alt="" className="aspect-video w-full rounded object-cover" loading="lazy" />
          <div className="flex flex-wrap items-end gap-3">
            <p className="w-full font-medium">{index + 1}. {name}</p>
            <label className="grid gap-1 text-sm">Anzeigedauer in Sekunden
              <input type="number" min={3} max={60} step={1} className={inputCls} value={Number.isFinite(durationSeconds) ? durationSeconds : ''}
                disabled={save.isPending} onChange={(event) => change(rows.map((item) =>
                  item.id === id ? { id, durationSeconds: event.target.valueAsNumber } : item))} />
            </label>
            <button type="button" className="underline disabled:opacity-40" disabled={index === 0 || save.isPending}
              onClick={() => reorder(index, index - 1)}>Nach oben</button>
            <button type="button" className="underline disabled:opacity-40" disabled={index === rows.length - 1 || save.isPending}
              onClick={() => reorder(index, index + 1)}>Nach unten</button>
            <button type="button" className="underline" disabled={save.isPending}
              onClick={() => change(rows.filter((item) => item.id !== id))}>Aus Rotation entfernen</button>
          </div>
        </li>;
      })}
    </ol>
    <PrimaryButton type="button" testId="save-banner-rotation" pending={save.isPending} disabled={!draft || !valid}
      onClick={() => save.mutate()}>Bannerrotation speichern</PrimaryButton>
    <FormStatus error={save.error ? errorText(save.error) : null} success={save.isSuccess ? 'Bannerrotation gespeichert.' : null} />
  </section>;
}
