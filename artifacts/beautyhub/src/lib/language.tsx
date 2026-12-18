import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Language = 'de' | 'en';
type LanguageState = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (de: string, en: string) => string;
};
const key = 'beautyhub-language';
const LanguageContext = createContext<LanguageState>({ language: 'de', setLanguage: () => {}, t: (de) => de });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => {
    try { return localStorage.getItem(key) === 'en' ? 'en' : 'de'; }
    catch { return 'de'; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem(key, language); } catch { /* Storage may be unavailable. */ }
  }, [language]);
  return <LanguageContext.Provider value={{ language, setLanguage, t: (de, en) => language === 'en' ? en : de }}>
    {children}
  </LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);

const englishCategories: Readonly<Record<string, string>> = {
  friseur: 'Hair salons', barbershop: 'Barbershops', nagelstudio: 'Nails & pedicures',
  kosmetik: 'Facials', massage: 'Massage & spa', wellness: 'Wellness & alternative treatments',
  'augenbrauen-wimpern': 'Brows, lashes & make-up', koerperbehandlungen: 'Body treatments',
  haarentfernung: 'Hair removal', 'tattoo-piercing': 'Tattoo & piercing',
};
export function categoryLabel(slug: string, name: string, language: Language) {
  return language === 'en' ? englishCategories[slug] ?? name : name;
}
