import { CustomerBadgeMark } from '@/components/badge-motifs';
import { useMyCustomerBadges } from '@/components/customer-badges';
import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@workspace/api-client-react';
import { UserRound } from 'lucide-react';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText, statusOf } from '@/lib/api';
import { useLanguage } from '@/lib/language';
import { sendBookingData } from '@/lib/booking';

const path = '/api/me/profile-photo';
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];

async function preparePhoto(file: File) {
  const image = await createImageBitmap(file);
  try {
    const crop = Math.min(image.width, image.height);
    if (crop < 128) return null;
    const size = Math.min(crop, 512);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, size, size);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('Photo encoding failed')), 'image/webp', 0.88,
    ));
  } finally { image.close(); }
}

export function CustomerProfilePhoto() {
  const { t } = useLanguage();
  const { userId } = useAuth();
  const badges = useMyCustomerBadges();
  const client = useQueryClient();
  const [draft, setDraft] = useState<Blob>();
  const [src, setSrc] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [preparationError, setPreparationError] = useState<string>();
  const query = useQuery({ queryKey: [path, userId], enabled: !!userId, retry: false, queryFn: async ({ signal }) => {
    try { return await customFetch<Blob>(path, { responseType: 'blob', signal }); }
    catch (error) { if (statusOf(error) === 404) return null; throw error; }
  } });
  const image = draft ?? query.data;
  useEffect(() => {
    if (!image) { setSrc(''); return; }
    const url = URL.createObjectURL(image);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  const save = useMutation({
    mutationFn: (photo: Blob) => customFetch(path, { method: 'PUT', body: photo, headers: { 'Content-Type': photo.type } }),
    onSuccess: async () => { await Promise.all([query.refetch(), client.invalidateQueries({ queryKey: ['/api/me/public-profile'] })]); setDraft(undefined); },
  });
  const remove = useMutation({
    mutationFn: () => sendBookingData(path, undefined, 'DELETE'),
    onSuccess: async () => { await Promise.all([query.refetch(), client.invalidateQueries({ queryKey: ['/api/me/public-profile'] })]); setDraft(undefined); },
  });
  const choose = async (file: File) => {
    setPreparationError(undefined); save.reset(); remove.reset();
    if (!imageTypes.includes(file.type) || file.size > 10 * 1024 * 1024) {
      setPreparationError(t('Wähle ein JPEG-, PNG- oder WebP-Bild bis 10 MiB.', 'Choose a JPEG, PNG or WebP image up to 10 MiB.'));
      return;
    }
    setPreparing(true);
    try {
      const prepared = await preparePhoto(file);
      if (prepared) setDraft(prepared);
      else setPreparationError(t('Das Bild muss mindestens 128 × 128 Pixel groß sein.', 'Use an image at least 128 × 128 pixels.'));
    } catch {
      setPreparationError(t('Das Foto konnte nicht gelesen werden.', 'The photo could not be read.'));
    } finally { setPreparing(false); }
  };
  const busy = preparing || save.isPending || remove.isPending;
  return <Panel title={t('Profilfoto', 'Profile photo')}>
    <p className="mb-3 text-sm text-muted-foreground">{t('Dein Foto ist standardmäßig privat. Die Freigabe steuerst du unter Öffentliches Profil.', 'Your photo is private by default. Manage sharing under Public profile.')}</p>
    <div className="flex flex-wrap items-center gap-4">
      <div className="grid justify-items-center gap-2">
      {src ? <img src={src} data-testid="customer-profile-photo" alt={draft ? t('Vorschau des Profilfotos', 'Profile photo preview') : t('Dein Profilfoto', 'Your profile photo')}
        className="h-24 w-24 rounded-full object-cover" /> : <span className="grid h-24 w-24 place-items-center rounded-full bg-secondary" aria-hidden><UserRound /></span>}
      {!!badges.data?.length && <div className="flex flex-wrap justify-center gap-1" data-testid="profile-photo-badges">
        {badges.data.slice(0, 3).map((badge) => <CustomerBadgeMark key={badge.organizationId + badge.kind + (badge.clubId ?? '')} badge={badge} />)}
      </div>}
      </div>
      <label className="grid gap-1 text-sm">{t('Foto auswählen', 'Choose photo')}
        <input type="file" accept={imageTypes.join(',')} className={inputCls} disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void choose(file);
          }} />
      </label>
    </div>
    {draft && <div className="mt-3 flex flex-wrap gap-3">
      <PrimaryButton type="button" testId="save-profile-photo" pending={save.isPending} disabled={busy}
        onClick={() => save.mutate(draft)}>{t('Foto speichern', 'Save photo')}</PrimaryButton>
      <button type="button" className="underline" disabled={busy} onClick={() => { setDraft(undefined); save.reset(); }}>
        {t('Auswahl verwerfen', 'Discard selection')}
      </button>
    </div>}
    {!draft && query.data && <button type="button" className="mt-3 text-destructive underline" disabled={busy}
      onClick={() => {
        if (window.confirm(t('Profilfoto löschen?', 'Delete your profile photo?'))) { save.reset(); remove.mutate(); }
      }}>{t('Profilfoto löschen', 'Delete profile photo')}</button>}
    {query.isPending && <p role="status">{t('Profilfoto wird geladen …', 'Loading profile photo…')}</p>}
    <FormStatus error={preparationError ?? (query.error || save.error || remove.error ? errorText(query.error ?? save.error ?? remove.error) : null)}
      success={remove.isSuccess ? t('Profilfoto gelöscht.', 'Profile photo deleted.') : save.isSuccess ? t('Profilfoto gespeichert.', 'Profile photo saved.') : null} />
  </Panel>;
}
