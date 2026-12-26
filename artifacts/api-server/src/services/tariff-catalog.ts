import { eq } from "drizzle-orm";
import type { BookingTransaction } from "./booking-quote";
import { db, tariffCatalog, type TariffConfiguration } from "@workspace/db";

export const tariffCodes = ["starter", "professional", "business_pro", "enterprise"] as const;
export const tariffFeatures = [
  ["overview", "Betriebsübersicht", "Übersicht", 0],
  ["setup", "Einrichtung und Betriebsprofil", "Einrichtung", 0],
  ["catalog", "Leistungen, Varianten und eigene Preise", "Leistungen", 0],
  ["booking", "Online-Buchung und Fachkraftwahl", "Buchungseinstellungen", 0],
  ["scheduling", "Strenge und flexible Terminvergabe", "Buchungseinstellungen", 0],
  ["gallery", "Galerie mit sechs Bildern je Standort", "Galerie", 0],
  ["calendar", "Terminverwaltung und einfache Sperrzeiten", "Terminkalender", 0],
  ["basicHours", "Öffnungszeiten und gemeinsame Arbeitszeiten", "Öffnungszeiten", 0],
  ["basicCrm", "Kundenprofile, Notizen und Buchungshistorie", "Kunden", 0],
  ["basicCancellation", "Standard-Stornoregeln", "Stornierung", 0],
  ["billing", "Mein Abo und Abrechnung", "Organisation", 0],
  ["bookingEmails", "Buchungs-, System- und Erinnerungs-E-Mails", "Benachrichtigungen", 0],
  ["professionalPrices", "Individuelle Fachkraftpreise", "Fachkraftpreise", 1],
  ["professionalDurations", "Individuelle Dauer je Fachkraft", "Fachkraftpreise", 1],
  ["individualHours", "Individuelle Arbeitszeiten und Abwesenheitsregeln", "Öffnungszeiten", 1],
  ["staffCalendars", "Erweiterte Fachkraftansichten", "Terminkalender", 1],
  ["staffAccounts", "Mitarbeitendenkonten", "Organisation", 1],
  ["staffPermissions", "Individuelle Rollen und Zugriffsrechte", "Organisation", 1],
  ["advancedBooking", "Erweiterte Buchungsregeln je Fachkraft", "Buchungseinstellungen", 1],
  ["advancedCancellation", "Stornoregeln je Leistung oder Fachkraft", "Stornierung", 1],
  ["cancellationAnalytics", "Erweiterte Stornostatistik", "Stornierung", 1],
  ["revenueAnalytics", "Umsatzberichte", "Berichte", 1],
  ["staffAnalytics", "Mitarbeitendenauswertung", "Berichte", 1],
  ["utilizationAnalytics", "Auslastungsanalysen", "Berichte", 1],
  ["advancedExports", "Erweiterte Berichts-Exporte", "Berichte", 1],
  ["advancedCrmFilters", "Erweiterte Kundenfilter", "Kunden", 1],
  ["customerAnalytics", "Kundenumsatz und Kundenanalyse", "Kunden", 1],
  ["reviews", "Bewertungsverwaltung", "Bewertungen", 1],
  ["reviewRequests", "Automatische Bewertungsanfragen", "Bewertungen", 1],
  ["marketingCampaigns", "Manuelle Marketingkampagnen", "Marketing", 1],
  ["loyaltyProgram", "Treueprogramm", "Marketing", 1],
  ["bundleSales", "Mehrleistungs-Pakete im Checkout", "Verkauf", 1],
  ["packageSales", "Leistungspakete mit Nutzungsguthaben", "Verkauf", 1],
  ["voucherIssuance", "Gutscheine ausstellen", "Verkauf", 1],
  ["voucherRedemption", "Bestehende Gutscheine einlösen", "Verkauf", 0],
  ["inventory", "Lagerbestand und Warenbewegungen", "Lager", 1],
  ["multiLocationAnalytics", "Filialvergleich und konsolidierte Berichte", "Berichte", 2],
  ["multiLocationExports", "Filialübergreifende Exporte", "Berichte", 2],
  ["multiLocationCalendar", "Gemeinsamer Filialkalender", "Terminkalender", 2],
  ["multiLocationCrm", "Standortübergreifende Kundenhistorie und Analyse", "Kunden", 2],
  ["staffCrmDelegation", "Delegierter Kundenkartei-Zugriff je Filiale", "Kunden", 2],
  ["multiLocationStaff", "Zentrale Mitarbeitendenverwaltung", "Mitarbeitende", 2],
  ["multiLocationAccess", "Filialübergreifende Zugriffsrechte", "Organisation", 2],
  ["multiLocationHours", "Öffnungszeiten je Filiale", "Öffnungszeiten", 2],
  ["multiLocationBooking", "Buchungseinstellungen je Filiale", "Buchungseinstellungen", 2],
  ["multiLocationCancellation", "Stornoregeln je Filiale", "Stornierung", 2],
  ["multiLocationInventory", "Filiallager und Warenübertragung", "Lager", 2],
  ["purchasing", "Lieferanten, Bestellungen und Wareneingang", "Lager", 2],
  ["marketingSegmentation", "Kundensegmentierung", "Marketing", 2],
  ["marketingAnalytics", "Erweiterte Kampagnenauswertung", "Marketing", 2],
  ["marketingAutomation", "Automatisierte Marketingkampagnen", "Marketing", 2],
  ["customerWinback", "Kundenrückgewinnung nach 30, 60 oder 90 Tagen", "Marketing", 2],
  ["prioritySupport", "Priorisierter Support", "Support", 2],
] as const;

export const defaultTariffs: TariffConfiguration = {
  starter: { profileLimit: 2, emailLimit: 750, enabled: [] },
  professional: { profileLimit: 8, emailLimit: 1500, enabled: [] },
  business_pro: { profileLimit: null, emailLimit: 3000, enabled: [] },
  enterprise: { profileLimit: null, emailLimit: null, enabled: [] },
};
tariffCodes.forEach((code, index) => {
  defaultTariffs[code].enabled = tariffFeatures.filter((feature) => feature[3] <= index).map(([id]) => id);
});

export const tariffDependencies = [
  ["customerWinback", "marketingAutomation"], ["marketingAutomation", "marketingCampaigns"],
  ["marketingAnalytics", "marketingCampaigns"], ["multiLocationExports", "multiLocationAnalytics"],
  ["multiLocationInventory", "inventory"],
] as const;

export async function publishedTariffs(database: typeof db | BookingTransaction = db) {
  const [row] = await database.select({ published: tariffCatalog.published }).from(tariffCatalog).where(eq(tariffCatalog.id, 1));
  return row?.published ?? defaultTariffs;
}
