import { useEffect, useState } from 'react';
import { statisticsChoiceKey } from '@/lib/site-statistics';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useLanguage } from '@/lib/language';

type CookieChoice = 'accepted' | 'rejected';

const storageKey = 'beautyhub-cookie-consent-v1';
const noticeKey = 'beautyhub-cookie-notice-visit';
const fontStylesheet = 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..700;1,9..144,300..600&family=Bricolage+Grotesque:opsz,wght@12..96,400..700&family=Spline+Sans+Mono:wght@400;500&display=swap';
const choiceClass = 'rounded-full border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

function parseChoice(value: string | null): CookieChoice | null {
  return value === 'accepted' || value === 'rejected' ? value : null;
}

function readChoice() {
  try {
    return parseChoice(window.localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function CookieSettings() {
  const { t } = useLanguage();
  const [choice, setChoice] = useState(readChoice);
  const [open, setOpen] = useState(false);
  const [statistics, setStatistics] = useState(() => {
    try { return localStorage.getItem(statisticsChoiceKey) === 'allowed'; }
    catch { return false; }
  });
  const saveStatistics = (enabled: boolean) => {
    try { localStorage.setItem(statisticsChoiceKey, enabled ? 'allowed' : 'denied'); } catch { /* blocked storage leaves statistics off */ }
    setStatistics(enabled);
  };
  const [visitAcknowledged, setVisitAcknowledged] = useState(() => {
    try { return window.sessionStorage.getItem(noticeKey) === '1'; }
    catch { return false; }
  });

  useEffect(() => {
    const syncChoice = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) setChoice(readChoice());
    };
    window.addEventListener('storage', syncChoice);
    return () => window.removeEventListener('storage', syncChoice);
  }, []);

  useEffect(() => {
    if (choice !== 'accepted') return;
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = fontStylesheet;
    document.head.append(stylesheet);
    return () => stylesheet.remove();
  }, [choice]);

  function saveChoice(value: CookieChoice) {
    try {
      window.localStorage.setItem(storageKey, value);
      window.sessionStorage.setItem(noticeKey, '1');
    } catch {
      // The choice still applies on this page when browser storage is unavailable.
    }
    if (value === 'rejected') saveStatistics(false);
    setVisitAcknowledged(true);
    setChoice(value);
    setOpen(false);
  }

  const explanation = t(
    'Bookity verwendet notwendige Cookies und Speicherfunktionen für die Anmeldung und deine Einstellungen. Mit deiner Zustimmung laden wir zusätzlich Schriftarten von Google.',
    'Bookity uses essential cookies and browser storage for sign-in and your settings. With your permission, we also load fonts from Google.',
  );
  const choices = (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={choiceClass} onClick={() => saveChoice('rejected')}>
        {t('Optionale ablehnen', 'Reject optional')}
      </button>
      <button type="button" className={choiceClass} onClick={() => saveChoice('accepted')}>
        {t('Optionale erlauben', 'Allow optional')}
      </button>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="block text-left hover:underline">
          {t('Cookie-Einstellungen', 'Cookie settings')}
        </button>
      </DialogTrigger>
      <DialogContent className="w-[calc(100%-2rem)] rounded-2xl text-foreground">
        <DialogTitle>{t('Cookie-Einstellungen', 'Cookie settings')}</DialogTitle>
        <DialogDescription>{explanation}</DialogDescription>
        {choice && <p className="text-sm">{choice === 'accepted'
          ? t('Externe Schriftarten sind erlaubt.', 'Optional fonts are allowed.')
          : t('Externe Schriftarten sind deaktiviert.', 'Optional fonts are disabled.')}</p>}
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={statistics} onChange={(event) => saveStatistics(event.target.checked)} />
          {t('Website-Statistik erlauben. Bookity zählt Seitenaufrufe und Buchungsschritte ohne Kontokennung.',
            'Allow site statistics. Bookity counts page views and booking steps without an account identifier.')}
        </label>
        {choices}
      </DialogContent>
      {!visitAcknowledged && !open && (
        <aside aria-labelledby="cookie-notice-title"
          className="fixed inset-x-3 bottom-3 z-30 mx-auto max-h-[60dvh] max-w-xl overflow-y-auto rounded-2xl border border-border bg-background p-4 text-foreground shadow-lg sm:inset-x-auto sm:left-4 sm:mx-0">
          <h2 id="cookie-notice-title" className="font-semibold">{t('Cookies und externe Inhalte', 'Cookies and external content')}</h2>
          <p className="my-2 text-sm text-muted-foreground">{explanation}</p>
          <button type="button" className="mb-2 underline" onClick={() => setOpen(true)}>{t('Einstellungen anpassen', 'Customize settings')}</button>
          {choices}
        </aside>
      )}
    </Dialog>
  );
}

