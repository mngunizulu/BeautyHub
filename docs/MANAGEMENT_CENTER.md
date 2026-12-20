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

Diese Stufe verwendet die bestehende Clerk-Development-Anwendung mit getrennten Konten und einem eigenen Login-Einstieg. Die eigene Domain und die Einladung aus dem Center mit E-Mail-Vorlage gehören zur weiteren Umsetzung. Die Rollen Betriebsbetreuung und Abrechnung steuern den Zugriff auf die internen Fachmodule. Die Rolle Support schaltet die gemeinsame Support-Warteschlange frei.

## Betriebsanträge und E-Mails

Unter **Betriebsanträge** einen Vorgang öffnen, Aktion und Sprache wählen und **E-Mail-Vorschau** aufrufen. Nach Prüfung von Empfänger, Vorlage und Text die Aktion bestätigen. Im lokalen Aufzeichnungsmodus wird die Nachricht als Datei gespeichert. Doppelte Requests mit derselben Vorgangs-ID erzeugen keine zweite Nachricht. Im Vorgangsverlauf stehen Vorlagenversion, interne Konto-ID und Ergebnis der Aufzeichnung.

## Betriebe und Abrechnung

Unter **Betriebe und Abrechnung** nach Tarif, aktivem Demo-Zugang oder Erstzahlungsstatus filtern und die gewünschte Sortierung wählen. **CSV exportieren** lädt das vollständige gefilterte Ergebnis bis 5.000 Betriebe herunter. Dafür ist die Rolle Abrechnung oder der Plattform-Owner erforderlich.

Die Betriebsbetreuung kann einen berechtigten Betrieb für **14 Tage** für die höheren Tarif-Funktionen freischalten. Die Freigabe endet automatisch. Der bestehende Tarif und Standortgrenzen gelten weiter. Ein Betrieb mit offener Erstzahlung oder einer Sperre kann hier keinen Demo-Zugang erhalten. Die Freischaltung löst keine Zahlung aus und veröffentlicht kein Profil.

Plattform-Owner und Abrechnungsteam übernehmen unter **Betriebe und Abrechnung** über **Rechnung erfassen** die Rechnungsnummer und das Fälligkeitsdatum vom Rechnungsbeleg. Die Ampel zeigt die älteste erfasste offene Rechnung. Nach Berliner Kalenderdatum wird sie ab 7 Tagen Überfälligkeit orange und ab 30 Tagen rot. Über **Rechnung als bezahlt markieren** bestätigt das Team den Zahlungseingang. Die Übersicht und der CSV-Export zeigen dann die nächste offene Rechnung. Die Erfassung und Zahlungsbestätigung speichern jeweils das Teamkonto und den Zeitpunkt. Die Erstzahlung bleibt separat sichtbar. Rechnungsdaten werden manuell erfasst.

## Support im Team

Öffne **Support** und wähle **Unzugewiesen**, **Meine Fälle**, **Teamfälle** oder **Erledigt**. Bei einem unzugewiesenen Fall wählst du **Fall übernehmen**. Die aktuell zuständige Person kann antworten, den Fall schließen und ihn bei Bedarf wieder öffnen.

Für eine Übergabe wählst du eine berechtigte Person aus und gibst eine interne Begründung an. Andere Supportmitglieder können einen zugewiesenen Fall mit Begründung übernehmen. Der interne Zuständigkeitsverlauf zeigt, wer wann übernommen oder übergeben hat. Kund:innen sehen ihre Nachrichten und die Supportantworten.

Wenn sich der Fall während eines Entwurfs ändert, prüfe den neuen Verlauf und bestätige anschließend **Verlauf geprüft · Entwurf weiterbearbeiten**. Nach einer Übergabe muss die neue zuständige Person antworten.

## Geplante Einrichtung in der Render-Vorschau

Nach ausdrücklicher Deployment-Freigabe die Migrationen bis 0077 gegen die Vorschau anwenden. Unter **Render → Vorschau-Datenbank** den externen Hostnamen und Datenbanknamen separat vom Verbindungs-URL ablesen. Beide mit der für die Vorschau vorgesehenen Datenbank abgleichen. Von einem vertrauenswürdigen Rechner mit Node und installierten Projektabhängigkeiten `pwsh -File scripts/bootstrap-render-ops-owner.ps1` ausführen. Die verschlüsselte Verbindung prüft das Serverzertifikat. Verbindungs-URL und Clerk-Development-Schlüssel werden verdeckt abgefragt. Für dieses Verfahren ist kein Render-Shell-Zugang erforderlich.

Das getrennte Owner-Konto muss eine verifizierte Haupt-E-Mail-Adresse haben und darf in der Vorschau keinem Kunden-, Betriebs- oder bestehenden Plattformadminkonto zugeordnet sein. Lokale Rollen werden nicht in die Vorschau übernommen. Anschließend unter `/ops` anmelden und unter **Team** für jede verifizierte interne Clerk-ID die benötigten Rollen vergeben. Die Betriebsbetreuung bearbeitet Anträge und Demo-Zugänge. Die Abrechnung verwaltet Rechnungen und Exporte. Der Support arbeitet mit der gemeinsamen Warteschlange. Teamverwaltung und Teamaudit sind dem Owner vorbehalten. Deaktivierte Konten verlieren den Zugriff bei der nächsten Anfrage.

Vor Teamfreigabe eine Anmeldung pro Rolle sowie Ablehnungen für andere Rollen, Kund:innen und Betriebsinhaber per UI und API prüfen. Testrechnungen verwenden und den E-Mail-Versand für die Prüfungen im Aufzeichnungsmodus halten.
