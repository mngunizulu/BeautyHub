import { useLanguage } from '@/lib/language';
import { useEffect } from "react";
import { useLocation } from "wouter";

const pages: Record<string, [string, string]> = {
  "/": ["Dein nächster Salon um die Ecke", "BeautyHub – Beauty- und Wellnessbetriebe in Deutschland mit klaren Leistungen, Preisen und Öffnungszeiten."],
  "/salons": ["Services", "Durchsuche BeautyHub nach Salon, Stadt oder Kategorie."],
  "/fuer-unternehmen": ["Für Unternehmen", "Betrieb auf BeautyHub registrieren, Schritt für Schritt einrichten und veröffentlichen."],
  "/sign-in": ["Anmelden", "Bei BeautyHub anmelden."],
  "/sign-up": ["Registrieren", "Ein BeautyHub-Konto anlegen."],
  "/konto": ["Mein Konto", "Profil, Einstellungen und Daten deines BeautyHub-Kontos."],
  "/unternehmen": ["Meine Betriebe", "Betriebe verwalten und neue anlegen."],
  "/einladung": ["Einladung annehmen", "Einladung in ein BeautyHub-Team annehmen."],
  "/admin/system": ["Systemstatus", "Aktueller Betriebszustand der Plattform."],
};

export function PageMetadata() {
  const { language } = useLanguage();
  const [location] = useLocation();
  useEffect(() => {
    const profile = location.startsWith("/salons/") ? location.slice(8).split("-").map((word) => word[0]?.toUpperCase() + word.slice(1)).join(" ") : null;
    const key = location.startsWith("/sign-in") ? "/sign-in" : location.startsWith("/sign-up") ? "/sign-up" : location.startsWith("/unternehmen/") ? "/unternehmen" : location;
    const english: Record<string, [string, string]> = {
      "/": ["Discover and book beauty services", "Find beauty and wellness businesses in Germany."],
      "/salons": ["Services", "Search for businesses by city, service or category."],
      "/konto": ["My account", "Manage your appointments and account settings."],
      "/sign-in": ["Sign in", "Sign in to BeautyHub."],
      "/sign-up": ["Create account", "Create a BeautyHub account."],
      "/admin/system": ["System status", "Current platform health and configuration."],
    };
    const [name, description] = (language === "en" ? english[key] : undefined) ?? pages[key] ?? (profile
      ? [profile, `Salonprofil ${profile} auf BeautyHub mit Leistungen, Preisen und Öffnungszeiten.`]
      : ["Seite nicht gefunden", "Diese BeautyHub-Seite ist nicht verfügbar."]);
    const title = `${name} | BeautyHub`;
    document.title = title;
    for (const [attribute, key, content] of [
      ["name", "description", description],
      ["property", "og:title", title],
      ["property", "og:description", description],
      ["property", "og:type", "website"],
      ["property", "og:locale", language === "en" ? "en_GB" : "de_DE"],
    ]) {
      let meta = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute(attribute!, key!);
        document.head.appendChild(meta);
      }
      meta.content = content!;
    }
  }, [language, location]);
  return null;
}
