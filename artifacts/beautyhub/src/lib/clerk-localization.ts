import type { Language } from '@/lib/language';

export async function loadClerkLocalization(language: Language) {
  if (language === 'en') {
    const { enUS } = await import('@clerk/localizations/en-US');
    return enUS;
  }
  const { deDE } = await import('@clerk/localizations/de-DE');
  return {
    ...deDE,
    signIn: {
      ...deDE.signIn,
      start: { ...deDE.signIn?.start, title: 'Willkommen zurück', subtitle: 'Melde dich bei BeautyHub an' },
    },
    signUp: {
      ...deDE.signUp,
      start: { ...deDE.signUp?.start, title: 'Konto anlegen', subtitle: 'Dein Privatkonto für Termine und Lieblingsbetriebe' },
    },
  };
}
