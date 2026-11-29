import { useLayoutEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FormStatus, Panel, PrimaryButton } from '@/components/forms';
import { appearanceKey, useAppearance, type Appearance, type Palette } from '@/lib/appearance';
import { errorText } from '@/lib/api';
import { sendBookingData } from '@/lib/booking';

const palettes = [
  { id: 'classic', name: 'Klassisch', swatches: ['#60244B', '#F6AA79', '#F9F5F1'] },
  { id: 'cobalt', name: 'Kobalt, Weinrot & Eiche', swatches: ['#2447A8', '#782F49', '#B99570'] },
] as const;

export function PlatformAppearance() {
  const qc = useQueryClient();
  const query = useAppearance();
  const [draft, setDraft] = useState<{ expected: Palette; palette: Palette }>();
  const preview = draft?.palette;
  useLayoutEffect(() => {
    if (!preview) return;
    document.documentElement.dataset.palettePreview = preview;
    return () => { delete document.documentElement.dataset.palettePreview; };
  }, [preview]);
  const save = useMutation({
    mutationFn: (value: NonNullable<typeof draft>) => sendBookingData<Appearance>('/api/admin/appearance', value, 'PUT'),
    onSuccess: (value) => { qc.setQueryData(appearanceKey, value); setDraft(undefined); },
  });
  const active = query.data?.palette;
  return <Panel title="Farbpalette">
    {query.isPending ? <p role="status">Farbpalette wird geladen …</p>
      : query.isError ? <button type="button" className="underline" onClick={() => void query.refetch()}>Farbpalette erneut laden</button>
      : active && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (draft) save.mutate(draft); }}>
        <p className="text-sm text-muted-foreground">Die Auswahl ist zunächst nur in diesem Browser sichtbar. Erst Speichern ändert die Farben für alle.</p>
        <fieldset disabled={save.isPending} className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Farbpalette wählen</legend>
          {palettes.map(({ id, name, swatches }) => <label key={id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3">
            <input type="radio" name="platform-palette" value={id} checked={(preview ?? active) === id} onChange={() => {
              save.reset(); setDraft(id === active ? undefined : { expected: active, palette: id });
            }} />
            <span>{name}</span>
            <span aria-hidden className="ml-auto flex gap-1">
              {swatches.map((color) => <span key={color} className="size-5 rounded-full border border-border" style={{ backgroundColor: color }} />)}
            </span>
          </label>)}
        </fieldset>
        <div className="flex flex-wrap gap-3">
          <PrimaryButton testId="save-platform-palette" pending={save.isPending} disabled={!draft}>Farbpalette speichern</PrimaryButton>
          {draft && <button type="button" className="underline" disabled={save.isPending} onClick={() => {
            setDraft(undefined); save.reset(); void query.refetch();
          }}>Vorschau verwerfen</button>}
        </div>
        <FormStatus error={save.error ? errorText(save.error) : null} success={save.isSuccess ? 'Farbpalette gespeichert.' : null} />
      </form>}
  </Panel>;
}
