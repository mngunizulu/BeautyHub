# Phase 7 · Doppelte Firmen-Trials

## Ausgangslage

- `startSaasTrial` in `artifacts/api-server/src/services/saas-subscriptions.ts` startet den konfigurierten Professional-Trial pro Organisation und schreibt einen `saas_changes`-Eintrag. `provisionBusiness` ruft ihn für direkt angelegte Organisationen ohne ausstehende Zahlung oder bezahlten Tarif auf. Die Abonnementtabellen in `lib/db/src/schema/subscriptions.ts` enthalten keine organisationsübergreifende Firmenidentität.
- Der Vollantrag erfasst Registerangabe und USt-IdNr. optional als Freitext. Aus diesen Eingaben allein geht keine Prüfung durch den Betreiber hervor. Bereits genehmigte Anträge können über `business_applications.organization_id` mit der Tarifhistorie verbunden werden. Ältere Betriebe können ohne diese Verbindung existieren.
- Aktuelle Stripe-Anträge durchlaufen eine kostenpflichtige Erstzahlung. Dieser Ablauf bleibt eigenständig. Die Probeabo-Prüfung gehört an die Stelle, an der tatsächlich ein kostenloser Trial vergeben wird. Zusätzliche Filialen sind vorhandene `locations` innerhalb einer Organisation und unterliegen den bestehenden Standortgrenzen.

## 1. Bestand zunächst lesend prüfen

1. Lokal die `saas_changes`-Einträge mit `action = 'trial'` auswerten, auch bei abgelaufenem, gekündigtem oder später aktiviertem Tarif. Aktuelle Trial-Abos ohne passende Historie gesondert sichtbar machen. Einen fehlenden Eintrag als unvollständigen Nachweis behandeln.
2. Historie mit verknüpften Vollanträgen abgleichen. Nur Fälle mit geeigneter verifizierter Kennung als bestätigte Firmenzuordnung ausweisen. Selbstauskünfte und Ähnlichkeiten bei Name, Adresse, Telefonnummer oder Vertretung können einen Review-Hinweis liefern. In der Vorschau reichen Status, interne IDs und aggregierte Zahlen.
3. Im Plattformadmin eine paginierte Nur-Lese-Vorschau mit den Ergebnissen **bestätigt**, **Prüfung nötig** und **kein Zuordnungsnachweis** vorsehen. Dieselben Daten für einen Trockenlauf der potenziellen Trial-Entscheidungen verwenden. Keine Zuordnung und keine Statusänderung beim Abruf.

## 2. Additive Datenbasis und Freigabe

- Eine interne Firmen-ID und verifizierte Kennungen getrennt speichern. Vorgeschlagener Primärnachweis ist ein geprüftes Registermerkmal mit Land, Registerstelle, Registerart und Nummer. Für Firmen ohne Handelsregistereintrag muss der Betreiber einen zulässigen Ersatznachweis und den Prüfprozess festlegen. USt-IdNr. nur nach fachlicher Freigabe und eindeutiger Zuordnung verwenden. Name, Kontakt, IP, Adresse oder Login dienen allein niemals als Sperrmerkmal.
- Eine bestätigte Kennung per Unique-Constraint an höchstens eine Firmen-ID binden. Mehrere bestätigte Kennungen können dieselbe Firma referenzieren. Korrekturen und Konflikte werden als nachvollziehbare Admin-Entscheidung modelliert. Roh-Nachweise und personenbezogene Steuernummern werden nicht zusätzlich im Trial-Register gespeichert. Format, Zugriff, Aufbewahrung und Löschung vor Einsatz abstimmen.
- Ein Trial-Register mit **einer Zeile pro Firmen-ID** erhält einen Datenbank-Unique-Constraint. Es enthält die vergebene Trial-Referenz und den Zeitpunkt. Die Zeile bleibt bei Ablauf, Kündigung oder Entfernung einer Organisationsverknüpfung erhalten, soweit die freigegebene Aufbewahrung das erlaubt. Der Migrationsentwurf schreibt zunächst keine Bestandsdaten. Bestätigte historische Zuordnungen erst nach separat freigegebenem, idempotentem Abgleich übernehmen. Bestehende Tarife, Laufzeiten, Rollen, Organisationen und Filialen bleiben dabei bestehen.

## 3. Neue Trial-Entscheidungen absichern

- Im transaktionalen Pfad um `startSaasTrial` die verifizierte Firmenzuordnung und das Trial-Register prüfen. Der Anspruch wird atomar mit der Trial-Erstellung gespeichert. Zwei gleichzeitige Anträge konkurrieren um denselben eindeutigen Registereintrag. Derselbe Antrag bleibt bei Wiederholung idempotent. Bei Rollback wird kein Anspruch verbraucht.
- Ein bereits verbrauchter Anspruch verhindert ausschließlich die Vergabe eines neuen kostenlosen Trials. Der Fall erscheint nachvollziehbar bei der Administration. Der bezahlte Antrag, verwaltete Zusatzfilialen und bestehende Rechte laufen über ihre heutigen Abläufe. Ein unklarer Firmenbezug wird manuell geprüft. Bis dahin wird keine unbestätigte Dublette unterstellt und kein neuer Trial automatisch vergeben.
- Einführung lokal im Beobachtungsmodus mit protokollierter Entscheidung. Durchsetzung erst nach Freigabe der Regel und Sichtung der Vorschau. Die Funktion soll abschaltbar sein, ohne die neue Historie zu löschen oder bestehende Rechte zu ändern.

## Lokale Abnahme

| Fall | Erwartung |
| --- | --- |
| Dieselbe verifizierte Firma mit anderer E-Mail oder Organisation | Ein Trial insgesamt. Ein alter Trial zählt auch nach Ablauf, Kündigung und Tarifwechsel. |
| Zwei parallele Anträge und wiederholter Submit | Ein DB-Anspruch und genau ein Trial-Ereignis. Ein Rollback hinterlässt keinen verbrauchten Anspruch. |
| Dieselbe Firma mit weiteren Filialen | Filialen bleiben im bestehenden Betrieb verwaltbar. Nur die vorhandenen Tarif- und Standortgrenzen gelten. |
| Zwei verifizierte Firmen mit gleicher Adresse, Vertretung oder Telefonnummer | Getrennte Prüfungen und jeweils eigener Anspruch. |
| Einzelunternehmen ohne eindeutige Kennung oder widersprüchliche Angaben | Review-Hinweis. Kein automatischer Trial und keine Dublettensperre für Antrag, Filiale oder bezahlten Tarif. |
| Bestandsbetrieb vor der Änderung | Gleiche Tarifdaten, Enddaten, Freischaltungen, Mitgliedschaften und Standorte vor und nach Migration und Vorschau. |
| Stripe-Erstzahlung und Admin-API | Bezahlter Checkout bleibt auf seinem bisherigen Pfad. Fremdmandanten und Nicht-Admins erhalten keinen Zugriff auf die Vorschau. |
| Datenmenge und Betrieb | Reale PostgreSQL-Constraints im Paralleltest prüfen. Vorschau mit repräsentativen synthetischen Daten und `EXPLAIN ANALYZE` messen. Import und Wiederholung ohne doppelte Einträge prüfen. |

Betroffene Bereiche sind die Vollantragsdaten in `lib/db/src/schema/business-applications.ts`, Tarifhistorie und Migrationen unter `lib/db`, der Freigabepfad in `artifacts/api-server/src/routes/business-applications.ts`, `provisionBusiness`, `startSaasTrial` und die bestehende Plattformadmin-Oberfläche für Betriebsanträge. Die Trial-Dauer bleibt über den vorhandenen Tarif konfiguriert.

Zur Freigabe stehen der zugelassene Firmenbeleg für Anträge ohne Registereintrag, der Umgang mit fehlender Bestandshistorie und die Aufbewahrung der Nachweise. Diese Planung umfasst keine Umsetzung und kein Render-Deployment. AGB-Abnahme und Render-Restore werden weiterhin separat verfolgt.
