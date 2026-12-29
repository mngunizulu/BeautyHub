import { useState } from 'react';
import { useAuth } from '@clerk/react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'wouter';
import { FormStatus, Panel, PrimaryButton, inputCls } from '@/components/forms';
import { errorText } from '@/lib/api';
import { getBookingData, sendBookingData } from '@/lib/booking';
import { useLanguage } from '@/lib/language';

export const publicProfileSettingsPath = '/api/me/public-profile';
type Badge = { organizationId: string; kind: 'regular' | 'vip' | 'club'; clubId?: string };
type Settings = { displayName: string; enabled: boolean; showPhoto: boolean; badges: Badge[] };
type Profile = Omit<Settings, 'badges'> & {
  id: string | null; hasPhoto: boolean; photoVersion: string | null; grants: Badge[]; badges: (Badge & { name: string; label?: string })[];
};
const key = (badge: Badge) => badge.organizationId + '/' + badge.kind + (badge.clubId ? '/' + badge.clubId : '');

export function CustomerPublicProfileSettings() {
  const { t } = useLanguage();
  const { userId } = useAuth();
  const [draft, setDraft] = useState<Settings & { photoVersion: string | null }>();
  const query = useQuery({ queryKey: [publicProfileSettingsPath, userId], enabled: !!userId,
    queryFn: ({ signal }) => getBookingData<Profile>(publicProfileSettingsPath, signal) });
  const save = useMutation({
    mutationFn: (data: Settings & { photoVersion: string | null }) => sendBookingData(publicProfileSettingsPath, data, 'PUT'),
    onSuccess: async () => { await query.refetch(); setDraft(undefined); },
  });
  const profile = query.data;
  const values = draft ?? (profile && { displayName: profile.displayName, enabled: profile.enabled,
    showPhoto: profile.showPhoto, photoVersion: profile.photoVersion, badges: profile.grants });
  const update = (patch: Partial<Settings & { photoVersion: string | null }>) => {
    if (values) setDraft({ ...values, ...patch });
    save.reset();
  };
  return <Panel title={t('Öffentliches Profil', 'Public profile')}>
    {profile && values && <form className="space-y-4" onSubmit={(event) => {
      event.preventDefault();
      const available = new Set(profile.badges.map(key));
      save.mutate({ ...values, badges: values.badges.filter((badge) => available.has(key(badge))) });
    }}>
      <p className="text-sm">{t('Ein öffentliches Profil ist über seinen Link sichtbar. Foto und Badges gibst du einzeln frei.',
        'Anyone with the link can see your public profile. You choose which photo and badges to share.')}</p>
      <fieldset disabled={save.isPending} className="space-y-3">
        <label className="flex items-center gap-2"><input type="checkbox" checked={values.enabled}
          onChange={(event) => update({ enabled: event.target.checked })} />
          {t('Öffentliches Profil aktivieren', 'Enable public profile')}
        </label>
        <label className="grid gap-1 text-sm">{t('Öffentlicher Anzeigename', 'Public display name')}
          <input required minLength={2} maxLength={60} className={inputCls} value={values.displayName}
            onChange={(event) => update({ displayName: event.target.value })} />
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" disabled={!profile.hasPhoto}
          checked={values.showPhoto && values.photoVersion === profile.photoVersion}
          onChange={(event) => update({ showPhoto: event.target.checked, photoVersion: profile.photoVersion })} />
          {t('Profilfoto öffentlich anzeigen', 'Show profile photo publicly')}
        </label>
        {!profile.hasPhoto && <p className="text-sm">{t('Lade zuerst ein Profilfoto hoch.', 'Upload a profile photo first.')}</p>}
        {!!profile.badges.length && <fieldset className="space-y-2">
          <legend className="font-semibold">{t('Öffentliche Badges', 'Public badges')}</legend>
          {profile.badges.map(({ organizationId, kind, name, clubId, label }) => {
            const badge = { organizationId, kind, clubId };
            return <label key={key(badge)} className="flex items-start gap-2 text-sm"><input type="checkbox"
              checked={values.badges.some((item) => key(item) === key(badge))}
              onChange={(event) => update({ badges: event.target.checked ? [...values.badges, badge] :
                values.badges.filter((item) => key(item) !== key(badge)) })} />
              {kind === 'club' ? label : kind === 'vip' ? 'VIP' : t('Stammkund:in', 'Regular customer')} · {name}
            </label>;
          })}
        </fieldset>}
      </fieldset>
      <PrimaryButton testId="save-public-profile" pending={save.isPending} disabled={!draft || values.displayName.trim().length < 2}>
        {t('Sichtbarkeit speichern', 'Save visibility')}
      </PrimaryButton>
      {profile.enabled && profile.id && <Link className="ml-3 underline" href={'/profil/' + profile.id}>
        {t('Öffentliches Profil ansehen', 'View public profile')}
      </Link>}
    </form>}
    <FormStatus error={query.error || save.error ? errorText(query.error ?? save.error) : null}
      success={save.isSuccess ? t('Sichtbarkeit gespeichert.', 'Visibility saved.') : null} />
    {save.isError && <button type="button" className="underline" onClick={async () => {
      await query.refetch(); setDraft(undefined); save.reset();
    }}>{t('Einstellungen neu laden', 'Reload settings')}</button>}
  </Panel>;
}
