# BeautyHub Management Center

Die lokale interne Oberfläche ist unter `/ops` des laufenden BeautyHub-Stacks erreichbar. Sie verwendet Clerk Development und eine eigene API unter `/api/ops`. Interne Freigaben liegen in `platform_staff`. Die vorhandenen Rollen und Routen des Marktplatzes bleiben gültig.

## Lokalen Plattform-Owner einrichten

1. Verwende eine separate Clerk-Development-Identität mit verifizierter Haupt-E-Mail-Adresse. Die Identität darf noch kein BeautyHub-Kundenkonto, Betriebskonto oder bestehendes Plattformadminkonto sein. Rufe mit ihr zuerst den internen Einstieg auf.
2. Starte oder aktualisiere den lokalen Compose-Stack, damit Migration 0073 verfügbar ist. Lade deinen bestehenden `CLERK_SECRET_KEY` aus der lokalen, ignorierten `.env` in die PowerShell-Umgebung. Führe diese Befehle im Projektordner für deinen lokalen Compose-Stack aus.

```powershell
Get-Content .env | ForEach-Object {
  if ($_ -match '^CLERK_SECRET_KEY=(.*)$') {
    $env:CLERK_SECRET_KEY = $Matches[1].Trim().Trim([char]34,[char]39)
  }
}
docker compose run --rm --no-deps -e CLERK_SECRET_KEY migrate pnpm --filter @workspace/db exec tsx src/bootstrap-platform-owner.ts user_DEIN_INTERNER_CLERK_ID
```

Der Befehl überprüft die Clerk-Development-Identität und die lokale Datenbank. Die Wiederholung für dieselbe Owner-ID ist idempotent. Eine andere Owner-ID wird abgelehnt. Die Einrichtung erzeugt einen Audit-Eintrag.

## Team pflegen

Das Owner-Konto öffnet im Management Center **Team**. Für eine bereits verifizierte, separate Clerk-Identität kann es Betriebsbetreuung, Abrechnung und Support einzeln oder kombiniert vergeben. Unter **Zugriff speichern** lassen sich Rollen und der aktive Zugang ändern. Der **Auditverlauf** zeigt Einrichtung, Freischaltung und Rechteänderungen mit internen IDs und Zeitstempeln. Eine Sperre gilt bei der nächsten API-Anfrage.

Diese Stufe verwendet die bestehende Clerk-Development-Anwendung mit getrennten Konten und einem eigenen Login-Einstieg. Die eigene Domain und die Einladung aus dem Center mit E-Mail-Vorlage gehören zur weiteren Umsetzung. Die Fachrollen sind bereits gespeichert. Die fachlichen Funktionen für Anträge, Abrechnung und Support werden in eigenen Schritten auf diese Rollen aufgesetzt.
