# Test report

## Management Center · Gemeinsame Support-Warteschlange am 20. Dezember 2026

- In vier unabhängigen Chromium-Sitzungen mit temporären Clerk-Development-Supportkonten wurde derselbe unzugewiesene Fall gleichzeitig beansprucht. Genau eine Anfrage erhielt HTTP 204, die drei anderen HTTP 409.
- Die zuständige Person übergab den Fall im Browser mit Begründung. Ihr offener Entwurf und der Antwortversuch eines unzuständigen Teamkontos wurden serverseitig abgewiesen. Die neue zuständige Person sendete zwei gleichzeitige Requests mit gleicher Vorgangs-ID. Die API bestätigte beide, speicherte genau eine Antwort und wies eine weitere Anfrage mit veralteter Fallversion ab. Ein drittes Teamkonto übernahm den Fall anschließend mit Begründung. Der interne Zuständigkeitsverlauf enthielt drei Einträge.
- Die API-Regression prüfte zusätzlich die Warteschlangen, das Schließen des übernommenen Falls und den Kundenzugriff. Die Supportantwort war für das Kundenkonto sichtbar. Interne Zuweisungen und Begründungen blieben im internen Verlauf. Migration 0076, 96 automatisierte Tests, Typecheck, Lint und Docker-Produktionsbuild bestanden.
- Temporäre Konten, Container und Volumes entfernt. Kein Live-Versand, Git-Push oder Render-Deployment.

## Management Center · E-Mail-Abnahme, Demo und Betriebs-CSV am 20. Dezember 2026

- Desktop-Chromium mit Clerk-Development-Owner in einem isolierten Docker-Stack. Die Vorschau der englischen Einladung erzeugte keine Datei. Nach Bestätigung wurde genau eine englische Einladung aufgezeichnet. Die anschließende Ablehnung in Deutsch erzeugte genau eine weitere Statusnachricht. Der Vorgangsverlauf bestätigte Sprache, Vorlagenversion und Capture-Status. Die API-Regression prüfte doppelte Requests und blockierte den internen Versand im Resend-Modus.
- Im selben Browserlauf wurde ein synthetischer Starter-Betrieb nach Tarif und Zahlungsstatus gefiltert, für 14 Tage freigeschaltet und danach über den Demo-Filter gefunden. Der CSV-Download startete und der gespeicherte Starter-Tarif blieb bestehen.
- API-Regression auf PostgreSQL 17 nach Migration 0075. Gast und Privatkonto sind vom internen Bereich ausgeschlossen. Betriebsbetreuung darf Demo vergeben, Abrechnung darf exportieren. Die Regression prüfte offene Erstzahlung, idempotente Demo-Freigabe, Rückfall auf Tarifrechte nach Ablauf, Schutz vor Tabellenformeln im CSV, Filterparität und Audit-Einträge. 95 Tests, Typecheck, Lint und Docker-Produktionsbuild bestanden.
- Die Anzeige beruht auf dem gespeicherten Status der Erstzahlung. Überfälligkeitsindikatoren bleiben bis zu einer belastbaren Rechnungsfälligkeit offen. Es gab keinen Live-Versand, Git-Push oder Render-Deployment.

## Management Center · Interner Login und Kontentrennung

- Lokaler Docker-Produktionsbuild und Migration 0073 auf separatem PostgreSQL 17 erfolgreich. In Desktop-Chromium vier temporäre Clerk-Development-Identitäten für Plattform-Owner, internes Team, Privatkonto und Betriebskonto verwendet.
- Separaten Login unter `/ops` im Browser geladen. Gast erhielt für die interne API HTTP 401. Privat- und Betriebskonto sahen keinen internen Arbeitsbereich und erhielten HTTP 403. Interne Identitäten konnten weder `/api/me` noch den bisherigen Admin-Endpunkt nutzen. Für beide wurde kein Marktplatzkonto angelegt.
- Owner-Bootstrap mit einer verifizierten Testidentität durchgeführt, für dieselbe ID idempotent wiederholt und für eine zweite ID abgelehnt. Im Owner-Browser Support-Rolle zugewiesen, Teamzugang entzogen und die Änderungen im Auditverlauf gesehen. Die bestehende Mitarbeitersitzung erhielt danach HTTP 403. Die API-Regression prüfte zusätzlich den gesperrten Zugang zu Team und Audit für Nicht-Owner sowie wiederholte Rechteänderungen ohne doppelten Audit-Eintrag.
- 93 automatisierte Tests, Typecheck und Lint bestanden. Testkonten, Container und Volumes entfernt. Kein Owner-Konto des Betreibers umgestellt. Kein Git-Push und kein Render-Deployment.

## Phase 7 · Firmen-Trial-Schutz und lokaler Restore

- Auf isoliertem PostgreSQL 17 wurde Migration 0072 eingespielt. Sie legt zwei Tabellen für bestätigte Firmenreferenzen und die Zuordnung zum Betriebsantrag an. Die bestehenden Datensätze werden durch die Migration nicht umgeschrieben.
- Die API-Regression prüfte verweigerten Zugriff für Privatkonten, ungeklärte Historie, die normalisierte Wiedererkennung eines Firmennachweises, Rollback und konkurrierende Trial-Ansprüche. Bei zwei parallelen Transaktionen gewann genau eine. Nach einer späteren Bestätigung blieb der verbrauchte Anspruch erhalten. 92 automatisierte Tests, Typecheck und ESLint bestanden.
- Im lokalen Chromium-Browser wurde ein bestehender synthetischer Betrieb mit zwei Filialen und historischem Trial über eine Clerk-Development-Admin-Sitzung geprüft. Nach Bestätigung des bürgerlichen Namens und der Anschrift zeigte die Vorschau den bereits erfassten Trial an. Firmen ohne belegte Historie blieben als Prüffälle sichtbar. Die Prüfsummen von Anträgen, Abos, Tarifhistorie, Standorten und Organisationen blieben unverändert. Der lokale Docker-Produktionsbuild bestand.
- Ein Backup nach Migration 0072 wurde in eine zweite lokale PostgreSQL-Datenbank wiederhergestellt. Die Zählwerte stimmten überein. 73 Migrationseinträge, drei Standorte, neun Leistungen und ein verbrauchter Trial-Anspruch waren vollständig wiederhergestellt.
- Die beiden Testabläufe verwendeten isolierte lokale Datenbanken. Keine Änderung an der Clerk-Instanzkonfiguration, kein Git-Push und kein Render-Deployment. Die freigegebenen Rechtstexte und der Restore in der Render-Zielumgebung bleiben offen.

## Phase 7 · Nur-Lese-Vorschau für Firmen-Trials am 18. Dezember 2026

- Die Vorschau unter `/admin/betriebe` liest genehmigte Vollanträge, Trial-Historie, hinterlegten Abostatus und Standortanzahl in Seiten von 20 Betrieben. Die API liefert interne IDs, Zählwerte und Prüfgründe. Bürgerliche Namen, Anschriften, Registerangaben und Kontaktdaten werden dabei nicht ausgegeben.
- Bei Einzelunternehmen und GbR sind Angaben zu Name und Anschrift ein Prüfanlass. Vollständigkeit des bürgerlichen Namens, Zuordnung der Anschrift und Echtheit des Nachweises bleiben manuell zu prüfen. Das Repository hat derzeit keinen eigenständigen Nachweisstatus für Firmenidentitäten. Vorhandene Selbstauskünfte gelten daher als ungeprüft. Fehlende Trial-Historie und mehrere Trial-Einträge eines Betriebs erhalten eigene Hinweise.
- Im lokalen Desktop-Chromium mit Clerk-Development-Plattformadmin geprüft. Ein Betrieb mit zwei Filialen und einem historischen Trial erschien einmal. Ein Betrieb mit aktuellem Trial-Status ohne Historieneintrag wurde zur manuellen Prüfung markiert. 22 synthetische Betriebe wurden über zwei Seiten ohne Duplikate geladen. Gast erhielt HTTP 401, ein Privatkonto HTTP 403 und ein ungültiger Cursor HTTP 400. Die Vorschau hat die Prüfsummen von Organisationen, Standorten, Anträgen, Abos und Tarifhistorie nicht verändert.
- 91 automatisierte Tests, Typecheck, gezieltes ESLint und lokaler Docker-Produktionsbuild bestanden. Der isolierte Stack wurde entfernt. Keine neue Migration, keine Trial-Sperre und kein Render-Deployment.

## Phase 7 · Cookie-Auswahl am 18. Dezember 2026

- Die deutsch- und englischsprachige Cookie-Auswahl bietet gleichwertige Schaltflächen zum Ablehnen und Erlauben. Über die Cookie-Einstellungen im Footer lässt sich die Entscheidung später ändern. BeautyHub speichert die Wahl pro Browser in `localStorage`.
- Google Fonts ist der konkret geprüfte optionale externe Dienst. Das Startdokument enthält dafür keine Stylesheet- oder Preconnect-Links mehr. Bei Ablehnung und ohne Auswahl verwendet die Seite vorhandene Systemschrift-Fallbacks. Mit aktiver Zustimmung fügt sie das Stylesheet hinzu. Widerruf entfernt es und weitere Seitenaufrufe lösen keinen neuen Abruf aus.
- In Desktop- und Mobile-Chromium geprüft. Erstbesuch ohne optionalen Abruf, Ablehnung über Neuladen hinweg, nachträgliche Zustimmung mit beobachtetem Abruf, erneut gespeicherte Zustimmung, Widerruf mit entferntem Stylesheet und anschließender Navigation ohne neuen Abruf. Die Antworten der Google-Font-Domains wurden kontrolliert simuliert. Der englische Dialog lässt sich per Escape schließen, ohne eine Wahl zu speichern. Nach einer Änderung kehrt der Fokus zum Footer-Button zurück.
- 18 Playwright-Fälle bestanden, darunter vier Cookie-Fälle und 14 öffentliche Regressionen für Suche, Navigation, Tastaturbedienung und den Clerk-Anmeldeeinstieg. Docker-Produktionsbuild, Frontend-Typecheck, gezieltes ESLint und `git diff --check` bestanden. Die Prüfung umfasst die aktuell eingebundene optionale Schriftquelle und die Auswahloberfläche.
- Die separate AGB-Abnahme der Privatregistrierung und die Render-Wiederherstellung bleiben offen. Kein Render-Deployment.

## Phase 7 · Mastercard-Webhook und Wiederholung am 18. Dezember 2026

- In Desktop-Chromium wurde ein neuer Mastercard-Testkauf mit dem Starter-Tarif im gehosteten Stripe Checkout durchgeführt. Die Admin-Freigabe löste die erste Testzahlung von 39,99 € aus. Stripe CLI lief mit demselben Sandbox-Schlüssel wie die lokale BeautyHub-API. Ein temporärer Loopback-Relay leitete den unveränderten Webhook-Body und seine Stripe-Signatur an BeautyHub weiter.
- Stripe lieferte `checkout.session.completed` und `payment_intent.succeeded`. BeautyHub antwortete auf beide mit HTTP 204. Das originäre Zahlungsereignis wurde zusätzlich aus der Stripe-Sandbox-API abgerufen und über die PaymentIntent-ID und die Zahlungs-ID dem geprüften Betriebsantrag zugeordnet. BeautyHub meldete `paid`, die kostenpflichtige Gutschein-API war verfügbar und der Standort blieb unveröffentlicht.
- Derselbe signierte `payment_intent.succeeded`-Body wurde zweimal gleichzeitig an den lokalen Webhook-Endpunkt gesendet. Beide Wiederholungen erhielten HTTP 204. Vor und nach der Wiederholung gab es für den isolierten Testkunden genau einen Stripe PaymentIntent, eine erfasste Mastercard-Testbelastung über 39,99 € und einen lokalen Audit-Eintrag `stripe_test_paid`. Die Stripe-Referenzen blieben gleich. Keine Doppelbelastung beobachtet.
- Die Webhook-Verarbeitung und der normale Zahlungsabgleich durch den Worker konnten beim ursprünglichen Ereignis gleichzeitig laufen. Der Test belegt die Zustellung, Annahme und idempotente Wiederholung sowie den konsistenten Zahlungsstatus. Welcher Prozess den ersten Statuswechsel geschrieben hat, wurde nicht isoliert.
- Der lokale Teststack, der Listener und die temporären Clerk-Testidentitäten wurden entfernt. Kein Anwendungscode geändert. Kein Render-Deployment und keine reale Abbuchung. Die Privatregistrierung wartet auf die AGB-URL, und der Render-Restore bleibt separat offen. [Offene Punkte](TODO.md)

## Phase 7 · Mastercard im Stripe-Sandbox-Browserlauf am 18. Dezember 2026

- Der erste Lauf erhielt HTTP 502 beim Anlegen der Checkout-Sitzung. Eine isolierte Stripe-Sandbox-Anfrage zeigte die Ursache. Die Sandbox aktiviert Managed Payments standardmäßig und Stripe lehnt damit Checkout-Sitzungen im Modus `setup` ab. BeautyHub setzt jetzt `managed_payments[enabled]=false` für diese Setup-Anfrage. Die Stripe-Kontoeinstellungen wurden nicht geändert. Die bestehende Integrationsprüfung prüft den Parameter für Karte und SEPA.
- **Browserlauf bestanden.** In Desktop-Chromium wurde ein neuer Betriebsantrag über eine echte Clerk-Development-Einladung eingereicht. Gehostetes Stripe Checkout nahm die offizielle Mastercard-Testkarte an. Der Rücksprung zu BeautyHub zeigte die hinterlegte Zahlungsmethode im Status `ready`. Vor der Admin-Freigabe war kein Betrieb angelegt. Nach Freigabe wurde das Dashboard geöffnet, der Zahlungsstatus erreichte `paid`, die kostenpflichtige Gutschein-API antwortete mit HTTP 200 und das Profil blieb unveröffentlicht. [Stripe-Testkarten](https://docs.stripe.com/testing#cards)
- Eine separate erfolgreiche Webhook-Zustellung wurde im Browserlauf nicht nachgewiesen. Der Stripe-CLI-Listener war bereit und der Test bestätigte den Zahlungsstatus in BeautyHub. Die automatisierten Tests decken Signaturprüfung und wiederholte Webhook-Ereignisse ab.
- Frischer Docker-Build, 90 automatisierte Tests mit isoliertem PostgreSQL 17 und gezieltes ESLint bestanden. Temporäre lokale Container, Volumes und Clerk-Testidentitäten wurden entfernt. Privatanmeldung DE/EN bleibt bis zu den freigegebenen AGB ausstehend. Die URL wird in [TODO.md](TODO.md) nachgetragen. Kein Render-Deployment. Die Render-Wiederherstellung bleibt separat offen.

## Phase 7 · Registrierung und Mastercard am 18. Dezember 2026

- **Privatregistrierung in Desktop-Chromium, Deutsch und Englisch.** Mit jeweils einer neuen Clerk-Development-Testadresse wurde ein zu kurzes Passwort abgelehnt. Die E-Mail-Adresse blieb im Formular erhalten. Die lokalisierte Eingabe für den E-Mail-Code erschien, Clerk bestätigte die Testadresse und leitete zu `/konto` weiter. In beiden Durchläufen fehlte im Registrierungsformular das Feld für die AGB-Zustimmung. Clerk meldete keinen Annahmezeitpunkt. BeautyHub lehnte `GET /api/me` mit HTTP 403 und `LEGAL_ACCEPTANCE_REQUIRED` ab. Die Erstnutzung des Privatkontos und die Marketingwahl im Profil bleiben für neu registrierte Konten in dieser Konfiguration unbestätigt.
- **Geschäftsregistrierung in Desktop-Chromium.** Nach Setzen von `BEAUTYHUB_ONBOARDING_APP_URL=http://localhost:18094` im isolierten Stack funktionierten Erstantrag, Admin-Einladung, echte Clerk-Development-Registrierung mit Passwort und Vollantrag. Die Zahlungsstatus-API meldete `submitted` und `enabled: false`. Die Zahlungsseite zeigte die fehlende Stripe-Testkonfiguration, und der Freigabeversuch des Admins lieferte HTTP 409.
- **Mastercard.** Im lokalen Stack fehlten die Stripe-Testzugangsdaten. Gehosteter Checkout, Mastercard-Testautorisierung und Zahlungsbestätigung bleiben offen. Die vollständige API-Integrationsdatei bestand mit 51 Tests unter PostgreSQL 17. Der enthaltene Kartentest simuliert die Stripe-Schnittstelle und prüft unter anderem die Belastung erst nach Admin-Freigabe, eine erforderliche Kartenbestätigung und die Freischaltung nach bestätigter Zahlung. Er belegt keinen Durchlauf mit einer Mastercard im gehosteten Stripe-Checkout.
- Für die Wiederholung der Privatregistrierung braucht die Clerk-Development-Instanz die ausdrückliche Zustimmung zu den freigegebenen Rechtstexten im Registrierungsdialog. Für Mastercard braucht der isolierte Stack die Stripe-Testschlüssel und den Test-Webhook wie im Projektstatus beschrieben. Die Clerk-Instanzkonfiguration wurde in dieser Prüfung nicht geändert. [Clerk-Dokumentation zur Zustimmung](https://clerk.com/docs/guides/secure/legal-compliance)
- Lokale Testdaten, temporäre Clerk-Development-Identitäten und abgefangene E-Mails. Kein Live-Versand, keine reale Abbuchung und kein Render-Deployment. Die Render-Wiederherstellung bleibt separat offen.

## Phase 7 · Lokaler Abschlusslauf am 18. Dezember 2026

**Ergebnis.** Der lokale Abschlusslauf ist durchgeführt. Die geprüfte Regression ist grün. Die vollständige Abnahme nach Originalplan bleibt wegen der unten aufgeführten Anforderungen offen. Die Wiederherstellung auf Render bleibt ein separater Nachweis.

| Prüfung | Ergebnis |
| --- | --- |
| Automatisierte Regression | 90 Tests in sechs Dateien mit frischem PostgreSQL 17 und Migration 0071, dazu `pnpm lint` und `pnpm typecheck` bestanden. Die Suite prüft unter anderem Rollen und Mandantengrenzen, Tarife und Bestandsschutz, Kalendersperren, Status und No-Show, Paketpreise, Gutscheinguthaben, Zahlungen und Webhooks. |
| Lokaler Produktionsbuild und Start | Frische Docker-Compose-Images gebaut, Migration erfolgreich, Startseite HTTP 200 und API-Datenbankstatus `connected`. Vite meldete Sourcemap-Warnungen. |
| Öffentlicher Browserlauf | 14 Fälle in Desktop- und Mobile-Chromium bestanden. Geprüft wurden Suche, Filter und leere Trefferlisten, Profilnavigation, Sprachwechsel beim Clerk-Login, Tastaturnavigation und geschützte APIs. |
| Angemeldeter Browserlauf | Vier Mobile-Chromium-Fälle mit getrennten Clerk-Development-Konten bestanden. Kundenbuchung mit mehreren Leistungen, Umbuchung und Storno im Betriebskalender, Galerie-Upload, Favoriten, Kategorien und Leistungsgruppen einschließlich Fachkraft und Variante. Im Browser des Inhabers zusätzlich Belegerstellung, eigene Berichtsspalte und Audit-Eintrag geprüft. |
| Standort und Tablet | Chromium bei 820 × 1180 ohne horizontalen Überlauf. Bei verweigertem Standort erschien die manuelle Stadtauswahl als Alternative. Bei freigegebenem Teststandort blieben im 5-km-Umkreis nur nahe Treffer. Die PLZ-API lieferte zwei Ortsteiloptionen für dieselbe synthetische PLZ, eine leere Liste für eine unbekannte PLZ und HTTP 400 bei ungültigem Format. |
| Betriebsantrag | Browser lehnte eine ungültige PLZ ab. Die API lehnte eine ungültige Telefonnummer ab. Eingaben blieben erhalten, korrigierter Antrag mit zwei Kategorien und zwei Standorten lieferte HTTP 202. Wiederholung mit derselben Request-ID lieferte dieselbe Vorgangsnummer. |
| Vorliegende lokale Nachweise | Gleichzeitige Buchung ergab genau einen Erfolg und einen HTTP-409-Konflikt mit aktualisierter Zeitauswahl. Der Zeitraster-Cache ließ frische Verfügbarkeit nach Buchung, Umbuchung und Storno abrufen. Frühere Läufe dokumentieren E-Mails in DE/EN, Erinnerung nach Umbuchung, Unterdrückung nach Storno, Retry bis zum endgültigen Fehler und Marketing-Abmeldung sowie den lokalen PostgreSQL-Restore. |

**Offene Punkte aus dem Originalplan**

- Versionierte Registrierungs-AGB mit serverseitigem Akzeptanznachweis und änderbare Cookie-Einwilligung sind nicht vollständig umgesetzt. Der bestehende Vorschau-Vertrag des Betriebsantrags deckt den Registrierungsnachweis nur teilweise ab. Für die endgültige Abnahme werden freigegebene Rechtstexte benötigt. Die getrennte Marketingwahl bei der Registrierung und der E-Mail-Verifizierungscode in beiden Sprachen wurden im Abschlusslauf nicht Ende zu Ende nachgewiesen.
- Firmenbezogene Trial-Dubletten sind offen. Die getestete Request-ID schützt die Wiederholung desselben Antrags. Für eine firmenbezogene Prüfung braucht es ein freigegebenes, verifiziertes Firmenmerkmal. Die Aufnahme mehrerer Standorte und bestehende Standortrechte sind separat geprüft.
- Der optionale grobe IP-Standortfallback ist im aktuellen Suchablauf nicht vorhanden. Der Browser-Nachweis umfasst Gerätestandort und manuelle Stadtauswahl. Mehrdeutige PLZ wurden über die API geprüft.
- Für Mastercard liegt der automatisierte Nachweis an der simulierten Stripe-Schnittstelle vor. Der gehostete Stripe-Testcheckout ist bisher Ende zu Ende für SEPA dokumentiert. Eine entsprechende Mastercard-Browserprobe steht aus.
- Die Wiederherstellung auf Render bleibt separat offen. Der lokale Restore ist weiter unten dokumentiert.

Der Abschlusslauf verwendete isolierte lokale Datenbanken, synthetische Testdaten und temporäre Clerk-Development-Testkonten. Testcontainer und Testvolumes wurden entfernt. Es gab keinen Live-Versand, keine Änderung an Bestandskonten und kein Render-Deployment.

## Phase 7 · Gleichzeitige Buchung desselben Termins

- Zwei getrennte Privatkonten wählten in Desktop-Chromium denselben freien Startzeitpunkt bei derselben Fachkraft und dieselben beiden Leistungen. Beide Browseranfragen wurden erst freigegeben, als beide Buchungsformulare abgeschickt waren. Der Test lief in einem isolierten Docker-Compose-Stack mit der aktuellen API und Testkonten in Clerk Development.
- Eine Anfrage lieferte HTTP 201 und bestätigte den Termin. Die andere lieferte HTTP 409. In PostgreSQL wurde für die Fachkraft und den Zeitraum genau eine bestätigte Buchung gefunden. Genau eine Buchung hielt das betroffene Personalintervall.
- Das zweite Browserfenster zeigte den Buchungskonflikt und forderte automatisch die Verfügbarkeit erneut an. Die belegte Startzeit fehlte anschließend in der API-Antwort und im Dropdown. Andere freie Zeiten waren weiterhin auswählbar.
- Die lokale Browserprobe bestand. Temporäre Container und Volumes wurden entfernt. Keine Änderung am Anwendungscode und kein Render-Deployment.

## Phase 7 · Karte in der Ergebnisliste bei Bedarf laden

- In der mobilen Listenansicht der Services-Suche wird Leaflet erst beim Öffnen der Karte angefordert. Auf dem Desktop lädt die Karte weiterhin automatisch. Eine einmal geöffnete Karte bleibt beim Wechsel zurück zur Liste erhalten.
- Der eigene JavaScript-Chunk der Services-Suche sank im lokalen Produktionsbuild von 161.162 auf 9.991 Byte bzw. gzip von 47.986 auf 4.093 Byte. Karten-JavaScript (44.643 Byte gzip) und Karten-CSS (rund 6,46 kB gzip) liegen separat und werden bei Bedarf geladen. Das sind Asset-Größen, keine gemessenen Ladezeiten.
- Netzwerkprüfung in Mobile-Chromium: kein Karten-JavaScript in der Listenansicht, genau ein Abruf beim Öffnen, erneutes Umschalten ohne weiteren Abruf. Kartenmarkierung und Ergebnisliste teilten ihre Auswahl. Desktop-Chromium lud die Karte automatisch, und der Klick auf den Pin wählte den passenden Listeneintrag. Kartenkacheln wurden im Test simuliert.
- 14 öffentliche Browserfälle auf Desktop und Mobilgeräten, beide zusätzlichen Kartenprüfungen, Produktionsbuild, Frontend-Typecheck und gezieltes ESLint bestanden. Kein Render-Deployment.

## Phase 7 · Terminverfügbarkeit im Browser mit Zeitraster-Cache

- Angemeldeter Desktop-Chromium-Lauf mit zwei getrennten Privatkonten und der aktuellen API im selben lokalen Prozess. Die Beobachtersitzung blieb auf der Ergebnisansicht und fragte nach jeder Änderung denselben Tag und dieselben beiden Leistungen neu ab.
- Die Buchung entfernte die gewählte Startzeit und eine überlappende Startzeit aus der beobachteten Liste. Bei der Umbuchung erschienen beide frei gewordenen Zeiten wieder, während die neue Startzeit verschwand. Nach dem Storno war die komplette ursprüngliche Liste wieder verfügbar.
- Geprüft wurde die serverseitige Aktualität bei erneuter Verfügbarkeitsabfrage. Keine Änderung an Bestandsdaten und kein Render-Deployment.

## Phase 7 · Endgültige E-Mail-Fehler und Zeitraster der Terminsuche

- Ein simulierter Anbieter hat fünf aufeinanderfolgende Zustellversuche abgelehnt. Die Testuhr wurde auf Minute 0, 1, 3, 7 und 15 gesetzt. Nach dem fünften Fehler blieb der Datensatz bei fünf Versuchen mit Status `failed` und ohne Zustellzeitpunkt. Der Worker wählte ihn weder zum früher rechnerisch möglichen sechsten Termin (Minute 31) noch einen Tag später aus, auch als wieder ein funktionierender Testanbieter bereitstand.
- Die Aktualisierung berechnet jetzt nur noch für ausstehende Nachrichten einen neuen Zeitpunkt. Bei endgültigen Fehlern bleibt der Zeitpunkt des letzten geplanten Versuchs erhalten. Bestehende Nachrichten wurden nicht umgeschrieben. Es gab keinen Live-Versand und kein Render-Deployment.
- Die Terminsuche speichert bis zu 64 unveränderliche Zeitraster nach Datum und Zeitzone pro Prozess. Der Cache enthält keine Termine, Verfügbarkeiten oder Mandantendaten. Der erneute Abruf der aktuellen Buchungsdaten bleibt Bestandteil der Verfügbarkeitsprüfung.
- Im lokalen Mikrobenchmark lieferten 180 wiederholte Aufrufe für drei bereits abgefragte Berliner Kalendertage dieselben 259.200 Minuten. Die Rasterberechnung sank von rund 2,24 Sekunden auf weniger als 1 Millisekunde bei Cache-Treffern. Der Benchmark misst ausschließlich diese Funktion, keine Endpunkt- oder Browserlatenz. Die Tests für den Wechsel zur Sommer- und Winterzeit blieben grün.
- 90 Tests in sechs Dateien bestanden mit isoliertem PostgreSQL 17 und Migration 0071. API-Typecheck, ESLint und Diff-Prüfung bestanden. Zwei fehlende Variantenfelder in einem vorhandenen synthetischen Testtermin wurden für den Typecheck ergänzt.

## Phase 7 · E-Mail-Wiederholung und Marketing-Abmeldung

- Im PostgreSQL-Integrationstest schlug der erste Zustellversuch beim simulierten Anbieter absichtlich fehl. Die Nachricht blieb mit einem Fehlversuch und einer Wartefrist von 60 Sekunden in der Warteschlange. Kurz vor Ablauf wurde der Testsender nicht aufgerufen. Genau zum Fälligkeitszeitpunkt liefen zwei Worker gleichzeitig. Der Testsender erhielt dieselbe Nachricht mit derselben Ereignis-ID genau einmal. Der Datensatz stand anschließend auf zugestellt mit insgesamt zwei Versuchen. Die Testuhr wurde explizit vorgerückt.
- Der Integrationstest bestätigte auch, dass eine bereits eingeplante Werbe-Folge-E-Mail nach dem Widerruf für den Betrieb bei Fälligkeit verworfen wurde. Der Testsender wurde für diese Nachricht nicht aufgerufen. Eine neue Kampagnen-Testaufzeichnung enthielt den abgemeldeten Kontakt nicht.
- Im angemeldeten Desktop-Browser wurde die Einwilligung im Kundenprofil erteilt, eine Kampagne mit einem Testempfänger aufgezeichnet und die Einwilligung wieder entzogen. Die Abmeldung blieb nach dem Neuladen erhalten. Die nächste Kampagnen-Testaufzeichnung enthielt null Empfänger.
- `pnpm test` mit isoliertem PostgreSQL 17 und Migration 0071 ergab 89 bestandene Tests in sechs Dateien. Die Browserprobe lief auf einem separaten lokalen Compose-Stack. Kampagnen wurden ausschließlich lokal aufgezeichnet. Kein Live-Versand und kein Render-Deployment.

## Phase 7 · Erinnerungen nach Umbuchung und Storno

- Im angemeldeten Desktop-Chromium mit einer temporären Clerk-Development-Kundensitzung, isoliertem PostgreSQL und lokalem Mail-Capture einen Termin gebucht, auf einen anderen Tag umgebucht und anschließend storniert. Buchungs-E-Mails und optionale Erinnerungen waren aktiv.
- Nach der Buchung lag genau eine ausstehende Erinnerung für 24 Stunden vor Beginn vor. Die Umbuchung entfernte diesen Eintrag und erzeugte genau eine neue Erinnerung mit eigener Ereignis-ID, 24 Stunden vor dem neuen Termin. Der Kalenderanhang behielt dieselbe Buchungs-ID und enthielt die aktualisierte Start- und Endzeit sowie Revision 1.
- Nach dem Browser-Storno war kein Erinnerungseintrag mehr in der Versandwarteschlange. Der lokale Worker verarbeitete die Storno-E-Mail. Für beide Erinnerungs-IDs waren keine Capture-Dateien vorhanden. Die zukünftigen Versandzeitpunkte wurden über die gespeicherten Zeitpunkte geprüft.
- Der Lauf bestand. Die temporären Container und Volumes wurden entfernt. Es gab keinen externen Mailversand, keine Änderung am Anwendungscode und kein Render-Deployment.

## Phase 7 · Umbuchungs-E-Mails und Kundenprofil

- Angemeldeter Desktop-Chromium-Lauf mit temporärem Clerk-Development-Kunden, isoliertem PostgreSQL und E-Mail-Capture. Im neuen Kundenprofil waren Deutsch, Buchungs-E-Mails und optionale E-Mail-Benachrichtigungen voreingestellt.
- Die erste Umbuchung erzeugte genau eine lokale Nachricht mit dem Betreff „Termin umgebucht“. Nach Umstellung der E-Mail-Sprache auf Englisch und separater Abwahl optionaler Erinnerungen blieben die Einstellungen nach einem Reload erhalten. Die zweite Umbuchung erzeugte „Appointment rescheduled“. Für sie wurde keine Erinnerung eingeplant.
- Beide Capture-Dateien enthielten die zutreffende HTML-Sprache, lokalisierten Nachrichtentext und Verwaltungslink. Beide Kalenderanhänge verwendeten dieselbe Buchungs-ID sowie die jeweils aktualisierte Start- und Endzeit. Die Kalenderrevisionen stiegen von 1 auf 2. Buchungs-ID und Preis blieben bei den Umbuchungen erhalten.
- Nach Deaktivierung der Buchungs-E-Mails bei wieder aktivierten optionalen Erinnerungen blieben beide Einstellungen nach Reload gespeichert. Die dritte Umbuchung war erfolgreich und legte keinen weiteren Benachrichtigungseintrag an. Ergebnis: drei Umbuchungen und zwei erfasste Umbuchungs-E-Mails.
- Der vollständige Lauf bestand nach Korrekturen am lokalen Testaufbau für Profil- und Dropdown-Selektoren sowie an der initialen Verfügbarkeitsabfrage. Keine Änderung am Anwendungscode. Kein externer Mailversand und kein Render-Deployment.

## Phase 7 · Paket-Checkout und Buchungs-E-Mails — 2026-12-18

- Der gespeicherte Desktop-Chromium-Regressionsfall bestand mit getrennten Clerk-Development-Konten als Betriebsinhaber und Privatkunde. Geprüft wurden zwei Leistungen mit 80 € Einzelpreissumme, ein Paketpreis von 65 €, ein 10-€-Rabatt mit Vorschau auf 55 € sowie das Entfernen des Codes.
- Bei der bestätigten Paketbuchung mit einem 75-€-Wertgutschein blieben 10 € Guthaben und 0 € offen. Ein fristgerechtes Storno und dessen HTTP-Wiederholung führten zu genau einer Gutschrift von 65 €. Guthaben und Zahlungsverlauf zeigten anschließend 75 € bzw. die Gutschrift von 65 €.
- Im lokalen Capture-Provider lagen genau eine deutsche Bestätigung und eine deutsche Storno-E-Mail vor. Betreff, Testempfänger und Kalenderstatus wurden in den erzeugten Dateien geprüft. Es gab keinen echten Versand oder Zahlungseinzug.
- Ein erster Vorlauf scheiterte nach erfolgreicher Buchung an einem Testhelfer, der eine leere HTTP-204-Antwort als JSON behandelte. Die korrigierte Browserprobe und der gespeicherte Test bestanden.

## Phase 7 · Paketprofil und nachgeladene Clerk-Sprachen — 2026-12-18

- Die Sourcemap des lokalen Vite-Produktionsbuilds ordnete dem Einstiegsskript rund 175 kB React DOM, 173 kB Clerk-Sprachdaten, 100 kB Workspace-Code, 66 kB Clerk React und 33 kB TanStack Query Core zu. Das sind Näherungswerte für minifizierten Code, keine getrennt gemessenen gzip-Anteile.
- Der Einstieg lädt die Clerk-Sprachpakete für öffentliche Seiten nicht mehr. Deutsch und Englisch sind getrennte Chunks. Authentifizierungsformulare und der Kontobereich warten auf die gewählte Sprache. Sprachpakete haben einen eigenen Cache, unabhängig von personenbezogenen API-Daten.
- Statisches JavaScript laut Manifest im identischen lokalen Produktionsbuild mit Sourcemaps: 762.433 → 589.733 Byte, gzip 239.613 → 196.041 Byte. Die Reduktion beträgt 43.572 Byte gzip bzw. 18,2 %. Das deutsche Paket umfasst beim Nachladen rund 19,6 kB gzip, das englische 24,1 kB gzip. Die Größenwarnung oberhalb von 500 kB bleibt sichtbar. Die Messung betrifft Asset-Größen und misst keine Seitenladezeit.
- 14 öffentliche Browserfälle auf Desktop und Mobilgeräten bestanden. Darin enthalten sind Anmeldung und Registrierung sowie der Wechsel Deutsch → Englisch → Deutsch direkt im Clerk-Anmeldeformular.

- Im Browser-Netzwerk geprüft: Die Startseite fordert keines der beiden Clerk-Sprachpakete an. Beim Aufruf der Anmeldung wird Deutsch geladen. Der Wechsel zu Englisch fordert erst dann den englischen Chunk an.
- Vier weitere angemeldete Mobilbrowserfälle bestanden, ebenso die separate Inhaberprüfung für Gutscheinverkauf, Bericht und Audit. Frontend-Typecheck, ESLint und Diff-Prüfung bestanden.

## Phase 7 · JavaScript für den Startseitenaufruf — 2026-12-18

- Anmeldung, Registrierung, Betriebsantrag und Systemseite werden erst bei Aufruf ihrer Routen geladen. Die vorhandene Ladeanzeige und Fehlerbehandlung gelten auch für diese Routen.
- Derselbe Vite-Produktionsbuild mit aktiviertem Manifest ergab für das Einstiegsskript und seine statisch importierten JavaScript-Dateien 782.418 gegenüber 762.390 Byte. Gzip ergab 246.589 gegenüber 239.578 Byte. Die Einsparung beträgt 7.011 Byte gzip, rund 2,8 Prozent. Die Messung erfasst Asset-Größen und keine Ladezeit im Netzwerk. Das Hauptbundle liegt weiterhin über Vites Warnschwelle. Frontend-Typecheck bestanden.

- 12 öffentliche Playwright-Fälle auf Desktop und Mobilgeräten sowie vier weitere Fälle im angemeldeten Mobilbrowser bestanden. Abgedeckt waren die nachgeladenen Anmelde-, Registrierungs- und Betriebsantragsseiten, Suche, Buchung, Galerie und Favoriten, Kategorien und Leistungsgruppen. ESLint für die Routing-Datei bestand.
- Ein kombinierter Vorlauf scheiterte an absichtlich für die Buchungsprobe veränderten Demodaten und traf beim Galerie-Test das API-Anfragelimit. Die Wiederholungen mit getrennten lokalen Compose-Projekten waren grün.

## Phase 7 · Render-Wiederherstellungsprobe

Im angemeldeten Render-Workspace wurde eine separate kostenlose PostgreSQL-Testinstanz für die Wiederherstellung beantragt. Render lehnte die Anlage ab, weil im Workspace bereits eine aktive kostenlose Datenbank vorhanden ist. Die Wiederherstellungsprobe in der Zielumgebung wurde daher nicht ausgeführt. Der lokale Restore- und Upgrade-Nachweis steht im folgenden Abschnitt. Die bestehende Datenbank und die laufende Vorschau wurden nicht verändert. Phase 7 bleibt für die Wiederherstellungsprobe auf Render offen.

## Phase 7 · Wiederherstellung und Startprüfung — 2026-12-18

- PostgreSQL-17-Sicherung auf Stand 0069 im Custom-Format erstellt, in eine separate Datenbank eingespielt und mit der regulären Migration zweimal bis 0071 aktualisiert. Der Zeilenvergleich für synthetische Konten, Mitgliedschaften, CRM-Freigaben, Gutscheinrestguthaben, Standorte, Leistungen und Abonnements war identisch. Geprüft wurden 72 Migrationseinträge und zwei leere additive Tabellen.
- Lokaler Docker-Compose-Build und Start mit den Images `phase7-0071-qa` auf Port 18090 bestanden. Web, API und Datenbank meldeten Bereitschaft. Die temporären Container und Volumes des Testprojekts wurden entfernt.

- Angemeldet in Mobile-Chromium (Pixel-7-Emulation) auf dem Compose-Stack mit synthetischen Konten in Clerk Development. Vier Fälle bestanden, keiner fehlgeschlagen oder übersprungen. Geprüft wurden Buchung mit Umbuchung und Storno, Galerie und Favoriten, Kategorien im Betriebsantrag sowie das Anlegen einer Leistungsgruppe mit Fachkraft und Variante. Separat im Inhaber-Browser: Gutscheinverkauf erfassen, getrennte Berichtsspalte und Audit-Eintrag prüfen.
- Zwei Vorversuche mit einem separat gestarteten Windows-Node-Prozess erreichten den Healthcheck nicht. Der vollständige Wiederholungslauf auf dem versionierten Compose-Stack bestand.

## Phase 6 · Abschlussprüfung — 2026-12-18

- PostgreSQL 17 wurde in getrennten temporären Containern bis Migration 0071 frisch migriert. `pnpm test` ergab 89 bestandene Tests in sechs Dateien. Die erweiterten Integrationsfälle prüfen Filialgrenzen, idempotente Freigaben, Bestandsschutz und Entzug auch ohne passenden Tarif, CRM ohne Zugriff auf private Notizen, Leistungsschreibzugriff, Terminstatus, Zahlungsbuchung ohne Rabatt- oder Erstattungsrecht sowie konkurrierende und widersprüchliche Erlöserfassung.
- Als angemeldeter Clerk-Development-Inhaber in Desktop-Chromium einen Geschenkgutschein über 23 Euro erzeugt und einen tatsächlichen Zahlungseingang von 20 Euro erfasst. Der getrennte Wert im Standortbericht und der Audit-Eintrag waren sichtbar. No-Show-Eingänge sowie deren Abgrenzung von Gebührenprognose, Gutscheineinlösung und Terminzahlungen wurden per API geprüft.
- Vier weitere angemeldete Desktop-Chromium-Fälle bestanden. Buchung mit Umbuchung und Storno, Galerie und Favoriten, Kategorien im Betriebsantrag sowie das Anlegen einer Leistungsgruppe mit Variante und Fachkraft.
- Frontend- und API-Build, TypeScript und ESLint bestanden. Vite meldete die bereits bekannten Sourcemap- und Bundlegrößenwarnungen. Es wurden weder Bestandsdaten noch Render verändert.

## Phase 6 · Individuelle Berichtsrechte und Audit — 2026-12-17

- Migration 0070 auf frischem PostgreSQL 17 angewendet. `pnpm test` mit unverändertem Demo-Seed und separater Testdatenbank ergab 89 bestandene Tests. Der erweiterte Berechtigungsfall prüft fehlenden Zugriff ohne Freigabe, Fremdfilialsperre, getrennte Lese- und Exportrechte, unveränderte Inhaberrechte, Entzug, Audit-Zugriff und idempotente Protokollierung.
- Frontend- und API-Build, TypeScript und ESLint bestanden. Keine Migration von Bestandsdaten und kein Render-Deployment.

### Angemeldete Desktop-Browserabnahme

Vier Playwright-Fälle mit getrennten temporären Clerk-Development-Konten und einer isolierten Datenbank bestanden.

| Ablauf | Geprüft |
| --- | --- |
| Kundenbuchung | Zwei Leistungen gewählt, Zeitfenster ausgewählt, simulierte Zahlungsmethode hinterlegt, Buchung bestätigt, umgebucht und storniert. Der Betriebskalender zeigte den aktualisierten Status. |
| Galerie und Favoriten | Foto hochgeladen, in die öffentliche Galerie übernommen und als Titel-, Leistungs- und Produktbild gewählt. Darstellung geprüft. Kunde hat den Betrieb gespeichert und im Konto wieder aus den Favoriten entfernt. |
| Leistungsgruppen | Gruppe direkt im Leistungsformular angelegt. Eine Fachkraft und eine Variante wurden der Leistung zugeordnet. |
| Betriebsantrag | Mehrere Kategorien im Formular ausgewählt. |

Für den Wiederholungslauf wurde die Pflicht-Stornoregel der synthetischen Testfiliale ergänzt. Die Galerieprüfung zielt jetzt exakt auf die Überschrift „Galerie“. Der vollständige API-Teststand stammt aus seiner eigenen frisch geseedeten Datenbank. Die Browserläufe legen zusätzliche Leistungen an und verändern dadurch den Seed-Bestand ihrer Testdatenbank.

## Phase 7 · Lokale Regression und Browserabnahme — 2026-12-17

| Prüfung | Ergebnis |
| --- | --- |
| `pnpm test` mit isoliertem PostgreSQL 17, Migrationen bis 0069, Demo-Seed und lokal konfiguriertem Clerk | 89 bestanden, 0 fehlgeschlagen. Enthält Rollen, Mandantentrennung, Tarife und Bestandsschutz, Paket-Checkout, Gutscheinrestguthaben, Stornos, Zahlung und Erstattung, Webhook-Validierung sowie die neue No-Show-Kennzahl. |
| Playwright `foundation.spec.ts` und `marketplace.spec.ts`, Desktop- und Mobile-Chromium | 14 bestanden, 0 fehlgeschlagen, 4 übersprungen. Geprüft wurden öffentliche Suche, Kategorien, Filterzustand nach Reload, Leerzustand, Anmeldeweiterleitung, Zugriffsschutz, Tastaturnavigation und Mehrfachkategorien im Betriebsantrag. Die übersprungenen Varianten benötigen vorbereitete Sitzungen für Galerie/Favoriten und Leistungsgruppen. |
| Separates lokales Desktop-Szenario als echter Clerk-Development-Betriebsinhaber | Bestanden. Kalenderregeln mit Vorschau, Terminabschluss, Storno, No-Show und Korrektur geprüft. Berichte mit Zahlungsstatus, Filialvergleich, Drilldown und Personalauswertung geprüft. Marketingentwurf, Vorlage, lokale Testaufzeichnung und Abmeldung geprüft. |
| `pnpm lint`, `pnpm typecheck`, Frontend- und API-Build | Bestanden. Vite meldet Sourcemap-Warnungen sowie ein Hauptbundle über 500 kB. |
| Isolierter Docker-Compose-Start auf Port 18090, Images mit Tag `phase7-qa` | Bestanden. Frischer Migrationslauf, gesunde Web-/API-Container, Homepage HTTP 200 und API mit verbundener Datenbank. Temporäre Container und Volumes entfernt. |
| PostgreSQL-Backup und Restore, `docker compose config --quiet` | Bestanden. Wiederhergestellte Datenbank mit 70 Migrationseinträgen, drei Standorten, neun Leistungen und zwei Exclusion Constraints verglichen. |

Der neue Integrationsfall stellt für einen No-Show eine Schätzung von 100 Euro sowie getrennte bestehende Zahlung und Erstattung von jeweils 65 Euro fest. Nach der Korrektur verschwindet die Schätzung aus dem Bericht. Ein früher Versuch mit fehlendem Demo-Seed und fehlender Clerk-Konfiguration war rot. Der korrekt vorbereitete Wiederholungslauf enthält sämtliche 89 Tests.

Der separate Betriebsinhaber-Test wurde mit dem lokalen Clerk-QA-Skript `.local/clerk-qa/run-phase6-comparison.mjs` ausgeführt. Er nutzt eine temporäre Testidentität und eine isolierte Datenbank. Die echte Stripe-SEPA-Abnahme beruht auf dem separat protokollierten früheren Durchlauf. Paket-Checkout und Gutscheinstorno wurden diesmal über die API-Suite geprüft. Eine erneute vollständige Kundenbuchung im Browser, die übersprungenen Browserfälle und eine Wiederherstellungsprobe im Zielhosting bleiben offen. Keine Render-Änderung und kein Live-Versand.

## Phase 6 · Filialvergleich, Mitarbeitende und Marketing — 2026-12-17

- 89 Tests auf isoliertem PostgreSQL 17 bestanden. Abgedeckt sind fremde Standort-IDs, erlaubte Filialauswahl, Einzelstandort bei Starter, Bestandsschutz und der Abgleich der zugeteilten Mitarbeitendenwerte mit dem Buchungswert. Marketing-Tests prüfen Mandantentrennung, Einwilligung und Widerruf, wiederholte Testaufzeichnung und eine Historie ohne Empfängeradressen.
- Chromium mit echter Clerk-Development-Sitzung eines temporären Betriebsinhabers. Zwei Filialen ausgewählt, Mitarbeitendenauswertung angezeigt und Einzelstandort aus der Vergleichstabelle geöffnet. Vorlage und Entwurf gespeichert, eine Kampagne lokal mit einem Kontakt aufgezeichnet und nach Widerruf mit null Kontakten wiederholt. Kein echter Versand.
- API-Generierung, Typprüfung, Lint der geänderten Dateien und Frontend-/API-Build bestanden.

## Phase 6 · Erste Standortberichte — 2026-12-17

- 89 automatisierte Tests mit isoliertem PostgreSQL 17 bestanden. Geprüft wurde der Statusfilter mit Abgleich von Anzahl, Buchungswert und Minuten gegen gespeicherte Termine. Typprüfung, Lint der geänderten Dateien und Frontend-/API-Build bestanden.
- Angemeldeter Chromium-Test mit zwei abgeschlossenen Terminen. Der Standortbericht zeigte 130,00 EUR Buchungswert, 120 Leistungsminuten und 130,00 EUR offenen Betrag ohne erfasste Zahlung. Bei einem stornierten Termin am Schließtag wurde eine Buchung und null Kapazität berichtet.

## Phase 5 · Angemeldete Browserabnahme — 2026-12-17

- Desktop-Chromium mit einer echten Clerk-Development-Sitzung und temporärem Betriebsinhaber. Synthetische Termine in isoliertem PostgreSQL 17. Geprüft wurden Regelvorschau, Vorrang des Schließtages, Erhalt bestätigter Termine, Zeitpunkt und Gebühr beim Nichterscheinen, No-Show-Korrektur, Abschluss, Betriebsstorno sowie separat ausgewiesener Zahlungsstatus ohne Abbuchung.

## Echte Clerk- und Stripe-SEPA-Abnahme — 2026-12-17

- Lokale Chromium-Abnahme mit temporären Identitäten in der vorhandenen Clerk-Development-Anwendung, isoliertem PostgreSQL 17 und separater temporärer Stripe-Sandbox. Ohne Privatkonto eingereichter Antrag, echte Clerk-Einladung, Passwort-Registrierung des Geschäftskontos und Vollantrag abgeschlossen.
- Gehostetes Stripe Checkout nahm das offizielle verzögert erfolgreiche deutsche SEPA-Testmandat an. Erst nach Admin-Freigabe wurde die Belastung veranlasst. Während Stripe `processing` meldete, war das Dashboard als Betriebsinhaber sichtbar und der Workspace-Endpunkt antwortete mit HTTP 200. Veröffentlichung und Kassen-/Gutschein-API lieferten `FIRST_PAYMENT_PENDING`.
- Der echte Stripe-Bestätigungswebhook setzte die Zahlung auf bezahlt. Derselbe Betrieb konnte danach die zuvor gesperrte API verwenden. Der Standort blieb unveröffentlicht. Temporäre Clerk-Testidentitäten und die lokale Testdatenbank wurden entfernt.
- Die Sandbox-Standardversion von Stripe lehnt das verwendete Checkout-Feld `payment_method_types` ab. Der Adapter setzt die kompatible Version `2025-02-24.acacia` ausdrücklich und akzeptiert zusätzlich temporäre `rkcs_test_`-Schlüssel. 89 automatisierte Tests einschließlich dieser beiden Eigenschaften bestanden erneut.
- Kein Render-Deployment und keine Änderungen an Bestandsbetrieben oder deren Zahlungen.

## Korrigierter Geschäftskundenablauf — 2026-12-17

- 89 automatisierte Tests mit frischem PostgreSQL 17 und Migrationen bis 0069. Clerk und Stripe an ihren externen Grenzen simuliert. Abgedeckt sind kontoloser Erstantrag, serverseitig ausgestellte Geschäftsregistrierung, kein Privatkonto im Geschäftspfad, Rollen- und Privat-API-Sperren, sofortiger Dashboardzugriff bei offener Erstzahlung, PostgreSQL-Veröffentlichungsschutz, Kartenbestätigung und SEPA-Verarbeitung, doppelte Freigaben und Webhooks sowie unveränderte Bestandsverträge.
- Eingangs- und Aktivierungsmails im lokalen Capture-Modus geprüft, einschließlich Statuslink und Aktivierung vor Zahlungsbestätigung.
- Zwei echte lokale Chromium-Läufe für das öffentliche Formular mit mehreren Kategorien, auf Desktop und Mobil, ohne Anmeldung. Der vollständige Browserdurchlauf mit echtem Clerk-Registrierungsticket und Stripe-Sandbox bleibt offen. Keine echte E-Mail, keine echte Zahlung und kein Render-Rollout in diesem Test.

## Stripe-Testzahlungen für neue Betriebsanträge — 2026-12-17

- 89 Tests in sechs Dateien bestanden. Frischer PostgreSQL-17-Testcontainer mit Migrationen bis 0066. Stripe wurde an der HTTP-Grenze simuliert. Die Antrags- und Admin-Routen, Signaturprüfung, Datenbanktransaktionen und der Zahlungsjob liefen im echten BeautyHub-Code.
- Geprüft wurden Preismanipulation, fremde Konten, fehlende Zahlungseinrichtung bei Freigabe, Checkout im Setup-Modus, fehlende Belastung vor Freigabe, parallele Freigaben und Worker, Karten-Zusatzbestätigung, asynchrones SEPA, Webhook-Signatur, Live-Event-Ablehnung, wiederholte Webhooks, Testschlüsselprüfung und die unveränderten Vertragsdatensätze bestehender Betriebe.
- Typprüfung, Lint der geänderten Dateien, Frontend-Build, API-Build, Compose-Konfiguration und Git-Diff-Prüfung bestanden. Keine Zahlung gegen Stripe ausgeführt.

## Kontentrennung und Betriebsanträge — 2026-12-17

- 88 Tests in sechs Dateien bestanden. Frischer PostgreSQL-17-Testcontainer mit Migrationen bis 0065. Geprüft wurden Verbraucherstandard, Sperre der direkten Anlage, unveränderte Legacy-Zugriffe, Admin-Autorisierung, Antrag-Retry, Linkersatz und Einmalverwendung, falsche Identität, Zuständigkeit, Rückfrage, Rückzug, Ablehnung, Ablehnung der Umwidmung bei bestehender Privatnutzung sowie parallele Freigabe mit genau einer Organisation und einem Freigabeereignis.
- Chromium mit echten Clerk-Development-Sitzungen und drei temporären Testkonten. Geprüft wurden Kontomenü und Privatkonto ohne Betriebsbereich, Erstantrag mit zwei Kategorien, Übernahme durch einen Plattformadmin, erfasste Einladungsnachricht, Sperre für den falschen Empfänger, Vollantrag inklusive Kontobestätigung im mobilen Viewport und Betriebszugang erst nach Freigabe für das getrennte Geschäftskonto.
- Der Einladungsversand lief im lokalen Capture-Modus. Kein Live-Dienst und kein Render-Deployment. Die isolierten Datenbanken und temporären Clerk-Testkonten wurden nach den Läufen entfernt.
- Typprüfung, Lint der geänderten Dateien und Frontend-/API-Build bestanden.

## Umsetzungsauftrag Phase 5 — 2026-12-17

- 87 Tests in 6 Dateien bestanden. Die API-Integration lief mit frischem PostgreSQL 17 und Migrationen bis 0063, mit gemockter externer Clerk-Grenze. Der Testlauf schloss die bestehenden Sommerzeit-Tests für Berlin ein.
- Geprüft wurden mandantenfremder Zugriff, Vorschau betroffener Termine, Zurückweisung einer veralteten Vorschau, Vorrang eines Schließtages, Ablehnung überlappender Sonderöffnungszeiten, erhaltene bestätigte Buchung und auf Sonderöffnungszeiten begrenzte Paket-Slots.
- Geprüft wurden Stornoherkunft, abgelehntes Nichterscheinen vor Beginn, Gebühr nach gespeicherten Bedingungen, nur ein Status- und Audit-Eintrag bei konkurrierenden Anfragen, Korrektursperre bei verbuchter Zahlung, Zugriffssperre für fremde Konten, idempotente Korrektur und getrennt ausgewiesener Erstattungsstatus.
- Typprüfung, Lint der Phase-5-Dateien, Frontend-Build und `git diff --check` bestanden. Im vollständigen Lint bleibt ein bestehender Befund zu `featureNames` in `saas-entitlements.ts`. Die neue Oberfläche wurde in diesem Lauf nicht in einem angemeldeten Browser geprüft.

## Stage 2 incremental verification
- Managed authentication provisioning succeeded; no credentials were printed.
- Additive migration applied without a database reset. Original 3 synthetic businesses / 9 services were explicitly verified.
- Full workspace `pnpm run typecheck` and `pnpm lint` passed.
- `LOG_LEVEL=silent pnpm test`: **53/53 passed** across 4 files (27 retained Stage 1 tests with updated auth/stage fixtures; 22 Stage 2 real-PostgreSQL API tests, one inactive-membership unit regression and three independent-panel data-preservation regressions).
- New coverage: stable returning identities, profile/preferences, no self-admin, atomic owner setup, drafts/resume, structured Essen address/hours, multiple organizations, tenant denial, service groups/variants/stable identifiers, public prices/soft archive, policy defaults/versioning, hashed expiring invitations, wrong-recipient rejection, concurrent single-use acceptance, role/deactivation/audit and user-scoped payment references/export/deletion requests.
- The external Clerk boundary alone is mocked in API integration tests. This does not establish provider registration/recovery browser success.
- Both managed app workflows restarted cleanly. Actual sign-in component screenshot rendered; only standard development-provider/browser warnings observed.
- **Actual browser journey executed:** managed signup component; new managed-provider test consumer signed in using the supported Clerk helper; profile/phone persistence across reload; six-step organization setup; Essen address; policy v2 (48h/50% late/100% no-show); employee/hours; service group and assigned €65/50min service; controlled publication; logout/protected redirect; public Essen discovery, correct price/address/hours, no demo badge; original demo preservation and 390×844 no-overflow check.
- **Original browser verdict: failure despite completing the path.** Saving booking settings from an already mounted panel overwrote hours saved by the neighboring panel. Tester restored hours to finish discovery; this workaround is not counted as a clean pass.
- **Fix confirmed:** partial panels merge only their owned fields into the latest workspace location instead of sending stale hidden fields. Three dedicated unit regressions passed. The same browser then verified Mon 10–19 hours survived saving lead 5h/advance 61 days without reload, the reverse hours save preserved those settings, and a reload preserved both. **Focused browser verdict: success.** No second full journey was launched.
- The tester unpublished only its own test business through the owner UI and logged out. Account and private fixture rows were retained; no existing user data was deleted.
- Frontend build passed with the managed service's non-secret `PORT=24812 BASE_PATH=/` inputs. Non-blocking source-map warnings from two existing UI scaffolds and a >500kB bundle warning remain; no production release is claimed.
- Final strengthened cross-tenant service update/archive assertions passed in the 42-test API recheck; the other 11 tests remained unchanged from the successful 53-test full run.
- Final API/web workflows restarted cleanly; live health returned connected, guest `/api/me` returned 401, and the public summary returned the preserved 3 businesses / 9 services / 9 categories after browser-fixture unpublication.
- Managed sign-up/sign-in identity integration was exercised programmatically; CAPTCHA/interactive provider signup and a real email-inbox recovery roundtrip were not exercised. Recovery remains provided by the managed sign-in component. No recovery email, invitation email, real card setup or payment was sent/processed.
- Repository Playwright smoke cases were updated for enabled managed auth and non-fixed public counts; the Playwright command itself has not been run. The browser evidence above comes from the actual managed-auth browser runner, not test discovery.

Only actual executed checks count as passed. Stage 1 uses unit tests and API integration against the real development PostgreSQL database, with uniquely identified temporary fixtures cleaned after the run.

## Initial results
- `pnpm --filter @workspace/api-spec run codegen` — **PASS**, generated hooks and validators and library typecheck.
- `pnpm --filter @workspace/db run generate` — **PASS**, initial migration for seven tables generated.
- `NODE_ENV=development pnpm --filter @workspace/db run migrate:dev` — **PASS**, migration applied to development only.
- `NODE_ENV=development pnpm --filter @workspace/db run seed:dev` — **PASS**, three synthetic salons, nine categories, nine services; no real accounts.
- `pnpm run typecheck` — **PASS**, initial complete workspace strict check.
- `pnpm test` — **INITIAL FAILURE: 26 passed, 1 failed.** Express's simple query parser treated `q[a]` as an unknown literal key; the generated non-strict schema stripped it, returning 200 instead of expected 400. Fixed by strict query-object validation, not by weakening the test. Final rerun below.

## Final results
- `LOG_LEVEL=silent pnpm test` — **PASS: 27/27** (7 policy unit tests, 20 real-DB API integration tests; 2 test files). The suite also verifies summary service counts against an independent SQL count.
- `pnpm lint` — **PASS**, zero warnings/errors across API, database and application source; generated component-library primitives excluded. Expanded frontend lint initially found the starter toast hook's type-only constant; the unused constant was renamed consistently and lint reran successfully.
- `pnpm run typecheck` — **PASS**, strict library and all application/script checks, after all source changes.
- `NODE_ENV=development pnpm --filter @workspace/db run seed:dev` — **PASS on repeat**, confirming idempotent synthetic data initialization.
- `pnpm exec playwright test --list` — **PASS**, six smoke cases discovered across desktop/mobile Chromium projects. **This did not run browser interactions.**
- Managed API workflow restart — **PASS**, esbuild completed and listener started; frontend workflow restart — **PASS**, Vite serving through Preview.
- Proxy HTTP checks — **PASS**: `/api/healthz` 200 with connected database; `/api/marketplace/summary` returned 3 businesses/9 categories/9 services; `/api/businesses/atelier-haar` returned 3 services and 6 opening-hour rows; `/api/admin/workspace` returned 401.
- Preview screenshots — **PASS for rendered views**: desktop homepage at 1440×1050 and mobile profile at 390×844. Browser capture logs showed no application runtime errors. Screenshots do not verify typing/menu/filter interactions.

## Additional defect found during Preview verification
The homepage initially showed zero total services despite correct individual salon catalogs. Inspection of generated SQL showed Drizzle's single-table select removed the qualifier on an interpolated outer ID inside a raw subquery; PostgreSQL bound it to the inner service ID instead. Replaced the nested aggregate with an explicit services/locations join, added an independent SQL-count regression assertion, reran the 27 tests, restarted the API and confirmed the actual response and homepage show 9 services. No test was weakened.

## Checkpoint evidence
No manually addressable Replit checkpoint identifier or creation tool was exposed. The Git CLI reported that this environment is not a Git repository. No commit/checkpoint is fabricated; recovery state, source, migration SQL and all executed-check results are persisted.

## Coverage intent and limits
Unit policy cases cover anonymous, cross-tenant, multi-membership, role-restricted and administrator boundaries. API integration checks exercise DB readiness including controlled failure, real persistence, public-only projections/visibility, name/service/city/category filtering, literal SQL/wildcards, validation, 404/error safety, category/summary counts, guest/forged-header denial, security headers and database constraints.

**NOT RUN:** Playwright browser interaction suite on initial build. Browser smoke tooling/spec is provided; screenshots are visual checks, not proof that interactions passed. No signed-in UI exists yet; real authentication/onboarding, authenticated tenant read/write isolation, booking/DST/concurrency, payments, inventory, security audit, performance/load and legal/fiscal compliance are not claimed or verified in Stage 1. These are assigned to their corresponding later roadmap stages.

## 2026-11-21 — Local handoff

- Baseline Windows test startup failed because native packages were excluded by workspace overrides. Restored Windows x64 packages and regenerated the lockfile.
- API code generation, strict typecheck, lint and workspace production build passed. The frontend build emitted sourcemap and bundle size warnings.
- Development migrations and fictional seed succeeded against isolated PostgreSQL 17. Vitest passed 55/55 tests across four files, including combined public service/price filters and malformed prices. The auth tests used fixture credentials and the existing Stage 2 identity mock.
- Docker Compose built the images, migrated PostgreSQL, and passed same-origin HTTP smoke checks for database readiness, seeded catalog totals, combined service/price search, SPA navigation fallback and JavaScript asset delivery.
- Playwright and live Clerk authentication were not run during this handoff.

### Marketplace variants and release packaging

- All 55 tests passed against an isolated PostgreSQL 17 database after explicit migrations and development seed. The public-profile integration test checked the active variant fields and archived-variant exclusion.
- API code generation, strict typecheck and ESLint passed. Production-oriented Compose validated and built both application images. Local runtime smoke checked both services, PostgreSQL readiness, catalog and variant response, SPA fallback and catalog persistence across an API/web restart.
- Browser interaction, live Clerk, public TLS and live production database operations were not exercised.

### 2026-11-22 — Variant search

- PostgreSQL 17 migrations and development seed succeeded. All 56 tests passed, including variant search, exact price cutoffs and archive exclusion. API contract generation, typecheck and lint passed. Browser tests were not run for this change.

### Public staff profiles

- PostgreSQL 17 migrations and development seed succeeded. All 57 tests passed, including public-name opt-in, private-field exclusion, tenant denial, deactivation and clearing a public name. Strict typecheck, lint and production build passed. Browser interaction was not run.

### Marketplace galleries and favorites

- Applied migration 0004 on PostgreSQL 17. All 59 tests passed, including gallery validation, byte persistence, tenant isolation, unpublishing/removal, favorite ownership, visibility and concurrent duplicate saves. Strict typecheck, lint and production build passed.
- Signed-in browser journeys and responsive Stage 3 acceptance remain unverified. Clerk development credentials are not configured in the test environment.

### Stage 3 browser acceptance

- Installed Playwright Chromium and built, migrated and seeded an isolated Docker Compose stack. Four public browser tests passed across desktop Chromium and Pixel 7 emulation, including query persistence, profile navigation, no horizontal overflow, empty results and reset.
- The signed-in owner/customer scenario was discovered in both projects and skipped because a Clerk development instance and test session files were unavailable. Live sign-in and the signed-in workflow remain unverified. See BROWSER_ACCEPTANCE.md.

### Signed-in Stage 3 acceptance and Stage 4 quotes

- Browser acceptance passed with configured Clerk development credentials on the isolated Docker stack. Six public/guest and two owner/customer tests passed across desktop Chromium and Pixel 7. The signed-in test covered gallery upload, preview, public image decoding, saving a salon, account persistence and removal. A mobile grid overflow that intercepted clicks was fixed and regression-tested.
- Two temporary Clerk accounts used official test tokens. Test accounts and saved browser state were removed after the run. Interactive email/SMS verification and account recovery were outside the test.
- PostgreSQL 17 migration and seed succeeded. All 60 unit/API tests passed including the new quote pricing, variant visibility, tenant location scope and timing/buffer test. API generation, typecheck and lint passed.

### Stage 4 booking acceptance

- PostgreSQL 17 migrations through 0007 succeeded. All 65 unit/API tests passed, including DST spring/fall rules, quote and policy validation, simulated-payment ownership, buffered duration, employee/resource exclusion constraints, concurrent contention and idempotency, waitlist notices, and synchronized customer and business booking records.
- Production workspace build, strict typecheck, lint and OpenAPI generation passed. Docker built and ran the migrated stack with configured Clerk development authentication.
- Two Stage 4 Playwright scenarios passed, covering the same end-to-end flow on desktop Chromium and Pixel 7 emulation. The journey begins in availability-filtered search and includes simulated payment setup, policy consent, confirmation, calendar verification, rescheduling and cancellation. Six public/guest browser regressions also passed.

### Stage 5 manual and walk-in calendar appointments

- Applied migration 0008 on a disposable PostgreSQL 17 instance. All 66 tests passed, including tenant-scoped creation, idempotent replay, walk-in date constraints, business calendar visibility and manual reservations blocking public availability.
- API generation, type checking, lint and workspace production build passed. Browser tests were not run for this increment. The user-facing local preview remained stopped.

### Stage 5 calendar, staff and private CRM acceptance

- Applied PostgreSQL 17 migrations through 0010. All 66 unit/API tests passed. Coverage includes calendar changes in customer views, stale move rejection, staff break booking conflicts, tenant isolation, CRM revision checks, visit segmentation and private PDF access.
- Ran two isolated Clerk Playwright operations journeys on desktop Chromium and Pixel 7. The journeys exercised drag/drop or the accessible move form, weekly breaks, creating a private customer, linking appointment history and uploading a document. API generation, type checking, the production build and lint passed.

## Stage 5.5 professional pricing — 2026-11-22

All 67 tests passed against PostgreSQL 17 through migration 0011. The added API coverage exercised tenant isolation, variant prices and durations, default fallback, automatic assignment, quote validation and historical prices after override changes.
Signed-in desktop and mobile Chromium journeys passed with the configured Clerk development instance. Both checked the named professional and the selected slot's EUR 77 total, then confirmed the booking, rescheduled it and checked that cancellation appeared on the business calendar.

## Stage 5.5 staff allocations and checkout summary

All 68 PostgreSQL-backed tests passed through migration 0012. The mixed-professional regression checks ordered staff intervals, quote assignment validation, rejection of an overlap on the second professional, rescheduling and cancellation.
Four signed-in Chromium journeys passed on the isolated Docker stack. Desktop and mobile each verified the checkout summary, booking, rescheduling and cancellation with one named professional and with two professionals assigned automatically.

## Stage 5.5 multi-service checkout

All 68 PostgreSQL-backed tests passed through migrations 0013 and 0014. API coverage verifies available and unavailable dates, note visibility for the booking owner, notice configuration and snapshot enforcement, and cancellation during the rescheduling cutoff. API generation, lint, type checking, and the production build passed. Browser acceptance for the new Task B controls remains pending.

## Stage 5.5 public profiles and calendar files

All 68 PostgreSQL-backed tests passed through migration 0015. Coverage includes owner profile edits and tenant permissions, public profile data, empty review state, review averages and ordering, exclusion of draft and cancelled-appointment reviews, and private calendar downloads through creation, rescheduling and cancellation. Browser acceptance for these controls remains pending.

## Stage 5.5 booking email and final acceptance

All 68 PostgreSQL-backed tests passed through migration 0016. The API test checks absence of email for a rejected booking, idempotent booking retries, delivery retry after failure, concurrent worker claims, and the three event snapshots. Lint, type checking, and production build passed.

Signed-in desktop and mobile Chromium passed the Essen marketplace and public profile flow, grouped four-service selection and variant, live availability calendar, named-professional pricing, notes, simulated payment, private calendar download, reschedule, and cancellation. The isolated Docker capture volume contained all six emails across the two bookings. Each sequence used the same calendar UID, included the booked variant and EUR 97 total, and marked cancellation appropriately. The live HTTPS gateway remains unconfigured.

## Stage 6 appointment payment records

All 68 PostgreSQL-backed tests passed through migration 0017. Coverage includes tenant isolation, rejection of fractional cents, concurrent overpayment prevention, idempotent replay, and settlement of the exact remaining balance. Signed-in desktop and mobile Chromium recorded one EUR 20 simulated card deposit each and showed EUR 57 outstanding. Both deposits were verified in PostgreSQL.

## Stage 6 appointment refunds and receipts

All 68 PostgreSQL-backed tests passed through migration 0018. Coverage includes private receipt authorization, refund idempotency, concurrent over-refund prevention, and preservation of the settled balance. Desktop and mobile signed-in Chromium each recorded a EUR 20 simulated deposit, cancelled the appointment, recorded a EUR 8.50 refund, and downloaded the receipt showing the refund. Both refunds were verified in PostgreSQL. Lint, type checking, API generation, and the production build passed.

## Stage 6 daily appointment reconciliation

All 68 PostgreSQL-backed tests passed. The daily report tests cover tenant access, invalid dates, pagination, and separating a payment and refund across the Berlin daylight-saving midnight boundary. Signed-in desktop and mobile Chromium showed each deposit and refund in the daily report and verified the counted-cash difference. PostgreSQL held EUR 40.00 in payments and EUR 17.00 in refunds across the two test bookings. API generation, lint, type checking, and the production build passed.

## Stage 6 appointment checkout discounts

All 68 PostgreSQL-backed tests passed through migration 0019. Coverage includes discount reason and amount validation, concurrent request replay, the adjusted settlement and balance, refund limits based on actual payment, and separate receipt and daily discount amounts. API generation, lint, type checking, and the production build passed. A signed-in browser test of the discount controls remains pending.

## Stage 6 retail checkout

All 69 PostgreSQL-backed tests passed through migration 0020. Coverage includes tenant isolation, integer-cent and quantity multiplication, concurrent replay, receipt authorization, and retail movements in daily reconciliation. Signed-in desktop and mobile Chromium each recorded a EUR 25 cash retail sale, found the sale in the daily history, and downloaded its receipt. PostgreSQL confirmed both sales. API generation, lint, type checking, and the production build passed.

## Stage 6 retail refunds

All 69 PostgreSQL-backed tests passed through migration 0021. Tests cover partial and full retail refunds, tenant access, concurrent refund caps, idempotent retries, receipt updates, and refund-day reporting. Signed-in desktop and mobile Chromium each recorded EUR 7.50 against a separate EUR 25.00 sale, found it in the daily report, and downloaded the updated receipt. PostgreSQL confirmed both refunds. API generation, lint, type checking, and production build passed.

## Stage 6 vouchers and customer payment history

All 69 PostgreSQL-backed tests passed through migration 0022. API coverage includes tenant access, voucher preview, rollback after invalid checkout, competing voucher redemptions, idempotent replay, and appointment settlement. The customer history test verifies owner-only access and exclusion of internal refund reasons and staff IDs. Signed-in desktop and mobile Chromium each issued a EUR 5 voucher, applied it to a EUR 25 retail sale, and downloaded the updated receipt. PostgreSQL confirmed both redemptions and EUR 40 received. API generation, lint, type checking, and the production build passed.
Signed-in desktop and mobile also verified that the customer sees a EUR 20 appointment deposit and a subsequent EUR 8.50 refund in their account history.

## Stage 7 location inventory foundation

All 70 PostgreSQL-backed tests passed through migration 0023. Coverage includes tenant and location access, normalized SKU uniqueness, image URL validation, idempotent receipts, concurrent corrections, archived history, and prevention of negative stock. Signed-in desktop and mobile Chromium each created an item, recorded a five-unit receipt, checked movement history, and verified that the low-stock warning cleared. Both balances were confirmed in PostgreSQL. API generation, lint, type checking, and the production build passed.

## Stage 7 suppliers and purchase orders

All 70 PostgreSQL-backed tests passed through migration 0024. Coverage includes tenant authorization, supplier edits, order creation replay, atomic rollback when a line becomes unavailable, concurrent receipt retries, and rejection of cancellation after receipt. Signed-in desktop and mobile Chromium created a supplier and purchase order, received three units, and saw the open movement history refresh to stock eight. Both completed orders were confirmed in PostgreSQL. API generation, lint, type checking, and the production build passed.

## Stage 7 retail stock integration

All 70 PostgreSQL-backed tests passed through migration 0025. Coverage includes server-owned catalog prices, concurrent oversell protection, request replay, and preservation of stock after a financial refund. Signed-in desktop and mobile Chromium each sold two units from a five-unit balance, found the retail sale in daily history, downloaded a receipt, and verified a stock movement and balance of three. Both sale-to-stock links were confirmed in PostgreSQL. API generation, lint, type checking, and production build passed.

## Stage 7 partial deliveries

All 70 PostgreSQL-backed tests passed through migration 0026. Coverage includes per-line received quantities, duplicate receipt retries, over-receipt rejection, and full receipt of the remaining items. Signed-in desktop and mobile Chromium each received one unit of a three-unit order, saw the order stay open, then received the remaining two. Both movements and final stock of eight were confirmed in PostgreSQL. API generation, lint, type checking, and the production build passed.

## Stage 7 purchase costs and inventory report

All 70 PostgreSQL-backed tests passed through migration 0027. Tests verify purchase-cost validation, optional legacy values, and preservation of order cost snapshots after catalog edits. Signed-in desktop and mobile Chromium verified EUR 22.50 after a five-unit receipt and EUR 45.00 after a second priced item at the same location. PostgreSQL confirmed both item balances and total value. API generation, lint, type checking, and the production build passed.

## Stage 8 campaign drafts and consent

All 70 PostgreSQL-backed tests passed through migration 0028. Coverage verifies default-off business consent, tenant-scoped draft access, aggregate-only audiences, completed and repeat eligibility, and withdrawal. Signed-in desktop and mobile Chromium saved a campaign draft, verified an empty opted-in audience, and reopened the saved draft. PostgreSQL confirmed both drafts. API generation, lint, type checking, and the production build passed.

## Stage 8 local campaign capture

All 70 PostgreSQL-backed tests passed through migration 0029. Coverage verifies capture access, duplicate retry handling, recipient and message snapshots, the account preference link, and exclusion after consent withdrawal. Signed-in desktop and mobile Chromium each captured an empty eligible audience and showed the capture in history. API generation, lint, type checking, and the production build passed.

## Stage 8 campaign templates

All 70 PostgreSQL-backed tests passed through migration 0030. API tests verify that templates stay within the business and can be updated independently of drafts. Signed-in desktop and mobile Chromium each saved and reloaded a template, revised it, and used it to create a separate draft. The original draft retained its subject. API generation, lint, type checking, and the production build passed.

## Stage 8 customer reviews

All 70 PostgreSQL-backed tests passed. Coverage verifies ownership, rejection of cancelled appointments and invalid ratings, one successful submission under concurrent requests, the saved account rating, and the resulting public review and average.

## Stage 8 business review replies

All 70 PostgreSQL-backed tests passed. Coverage verifies that only the reviewed business can reply, unpublished reviews are excluded, staff receive no customer identifiers, and saved and cleared replies are reflected through the review API. See the Stage 8 signed-in review acceptance results below.

## Stage 8 review reporting

All 70 PostgreSQL-backed tests passed through migration 0031. Coverage verifies authentication, reason validation, rejection of unpublished reviews, duplicate reports submitted concurrently, private storage, and continued public visibility. API generation, lint, type checking, and the production build passed. See the Stage 8 signed-in review acceptance results below.

## Stage 8 review moderation

All 70 PostgreSQL-backed tests passed through migration 0032. Coverage verifies guest and business-owner denial, platform administrator access, the private queue, review hiding and restoration, report dismissal, and audit records. See the Stage 8 signed-in review acceptance results below.

## Stage 8 signed-in review acceptance

Desktop and mobile Chromium passed against a fresh isolated Compose stack through migration 0032 and the Clerk development instance. Each run published a review from a completed fixture appointment, saved a public business reply, submitted a private report, and hid and restored the review as a platform administrator. PostgreSQL confirmed two resolved reports, two restored reviews, and corresponding hide and restore audit events. The test reset the temporary administrator flag.

## Stage 8 loyalty earning

All 70 PostgreSQL-backed tests passed through migration 0033. Coverage verifies tenant permissions, default-off and paused programs, exclusion of guest appointments and no-shows, concurrent completion retries, and unchanged past awards after a rate change. Signed-in desktop and mobile Chromium passed with loyalty enabled. The customer balance increased by eight points after each completion. API generation, lint, type checking, and the production build passed.

## Stage 8 retention completion

All 70 PostgreSQL-backed tests passed through migration 0037. Coverage includes concurrent loyalty exchanges, account-bound voucher redemption, transferable gift issuance and single-use checkout, idempotent package purchases, concurrent spending of the final visit, fixed-term membership renewal, reminder rescheduling, and follow-up suppression after consent withdrawal. API generation, lint, type checking, and the production build passed.

Signed-in desktop and mobile Chromium each verified the points exchange, simulated service-package purchase, fixed-term membership enrollment, gift-code issuance, and the review and moderation flow. Each browser ran against its own synthetic tenant. The temporary test stack was removed.

## Stage 9 business analytics

All 70 PostgreSQL-backed tests passed. Analytics coverage reconciles booking counts, payment and refund totals, staff attribution on shared bookings, current stock valuation, and captured marketing counts with source records. It also verifies tenant denial, foreign-location denial, and payment and refund attribution across midnight in the location’s time zone. Signed-in desktop and mobile Chromium verified date and location filtering and the reported cancellation from the booking flow. API generation, lint, type checking, and the production build passed.

## Stage 9 business SaaS subscriptions

All 71 PostgreSQL-backed tests passed through migration 0038. Tests cover trial expiry, tenant and role boundaries, platform plan edits, stale quotes, duplicate billing requests, plan upgrades and downgrades, cancellation, and concurrent location creation at the plan limit. Signed-in desktop and mobile Chromium verified plan activation, switching, cancellation, and the history shown to the business owner. PostgreSQL recorded four simulated activations and two cancellations. API generation, lint, type checking, and the production build passed.

## Stage 9 platform business administration

All 71 PostgreSQL-backed tests passed through migration 0039. Coverage verifies platform authorization, one audit event for concurrent duplicate suspension, public profile and booking suppression, continued workspace access, and restoration with verification intact. Signed-in desktop and mobile Chromium verified the directory, public verification indicator, suspension, reactivation, and removal of verification. PostgreSQL showed an audit entry for each of the four actions in both completed runs. API generation, lint, type checking, and the production build passed.

## Stage 9 platform customer accounts

All 72 PostgreSQL-backed tests passed through migration 0040. Coverage verifies platform-only access, a limited customer response, active business ownership counts, stale-request rejection, and a single review record under concurrent requests. Signed-in desktop and mobile Chromium verified the queue, customer search, review acknowledgment, and continued access to the customer account and request. PostgreSQL confirmed two review records linked to their original requests. API generation, lint, type checking, and the production build passed.

## Stage 9 support cases

All 73 PostgreSQL-backed tests passed through migration 0041. Tests cover customer isolation, platform authorization, concurrent submission retries, closure, and reopening. Signed-in desktop and mobile Chromium each opened a case, posted an administrator reply, closed the case, and confirmed the customer could still read the conversation. PostgreSQL confirmed both cases, replies, and closure events. API generation, lint, type checking, and the production build passed.

## Stage 9 platform overview and settings

All 74 PostgreSQL-backed tests passed through migration 0042. Coverage verifies platform-only access, aggregate reconciliation, rejection of stale settings, one audit record for concurrent duplicate settings changes, and that pausing intake blocks new registrations and cases while preserving existing conversations. Signed-in desktop and mobile Chromium verified the dashboard and paused and resumed support intake. PostgreSQL confirmed four changes and both controls restored to enabled. API generation, lint, type checking, and the production build passed.

## Stage 9 detailed business reporting

All 74 PostgreSQL-backed tests passed. The tests reconcile the service and staff breakdowns to the recorded payments and refunds and verify first-visit and returning-customer classification. Signed-in desktop and mobile Chromium verified that the new report sections render with the date and location filters. API generation, lint, type checking, and the production build passed.

## Stage 9 capacity utilization

All 74 PostgreSQL-backed tests passed. Tests verify that overlapping breaks and booking blocks subtract time once, confirmed appointments count within staff capacity, and completed appointments continue to count after their active reservations are released. Signed-in desktop and mobile Chromium verified 540 scheduled minutes and zero occupied minutes after cancellation. API generation, lint, type checking, and the production build passed.

## Stage 10 account export and recovery rehearsal

All 74 PostgreSQL-backed tests passed. Coverage checks export ownership and field exclusions for bookings, payment references, refunds and support messages. API tests also verify a controlled 403 response for an unsupported write origin. Signed-in desktop and mobile Chromium downloaded and parsed the JSON export and verified the fixture booking in the result. A PostgreSQL 17 dump restored into an independent test database with matching migration records, fixture counts and exclusion constraints. API generation, lint, type checking, and the production build passed.

## Stage 10 deletion-request safeguards

All 74 PostgreSQL-backed tests passed. Tests cover protected assessment counts, duplicate withdrawals, preservation of review acknowledgments, and stale review and withdrawal requests against a newer request. Signed-in desktop and mobile Chromium verified assessment, review and withdrawal. PostgreSQL confirmed two acknowledgments remained after withdrawal. API generation, lint, type checking, and the production build passed.

## Stage 10 synthetic account erasure

All 75 PostgreSQL-backed tests passed. The erasure regression checks administrator authorization, disabled and live-key modes, review and timestamp requirements, rollback for retained payment references, deletion of account-linked support data, and prevention of local account reprovisioning. Signed-in desktop and mobile Chromium verified that an administrator could confirm an erasure attempt and that an existing booking blocked it. The customer could still withdraw the request. API generation, lint, type checking, and the build passed.

## Stage 10 route loading

The first-party JavaScript entry fell from 244.50 kB to 180.48 kB gzipped in comparable local production builds. A desktop Chromium request trace confirmed that the home page deferred salon discovery, salon detail, account, workspace and platform customer chunks. Opening salon discovery fetched its chunk. Six public Playwright checks and two signed-in booking and administrator review journeys passed across desktop and mobile Chromium. The gallery and favorites checks were skipped because their fixture credentials were absent from the public run. Lint, type checking and the build passed.


## Stage 10 keyboard navigation

Eight public Playwright checks and two signed-in booking journeys passed on desktop and mobile Chromium. Coverage includes native keyboard focus on the main landmark and the booking section, current-page semantics in both navigation layouts, and opening the mobile disclosure with Enter and dismissing it with Escape. Dismissal returns focus to the menu button. Lint, type checking and the application Docker build passed. Screen-reader testing and a broader accessibility review remain open.

## Stage 10 booking calendar accessibility

Signed-in desktop and mobile Chromium passed the grouped-service booking scenario. Both runs clear the native date field, change the service selection, confirm the calendar still loads, select a date with Enter, check that focus stays on the pressed date, and verify the availability announcement. The journey also covers booking, rescheduling and cancellation. Lint, type checking and the Docker web build passed. Browser assertions verify live-region content. Manual screen-reader testing remains open.

## Stage 10 appointment management accessibility

Signed-in desktop and mobile Chromium verified the customer appointment flow. Enter opens rescheduling and focuses the date field. Escape closes the form and returns focus to Umbuchen. Search results and a successful reschedule update the status region. Cancellation moves focus to the updated appointment, and the business calendar reflects the cancellation. Lint, type checking and the Docker application build passed. Manual screen-reader testing remains open.


## Stage 10 local release verification

All 75 PostgreSQL-backed tests passed after applying all 44 migrations to a fresh PostgreSQL 17 database. Lint, type checking and the full workspace build passed. The production dependency audit returned zero advisories. The production Compose file parsed with placeholders.

All 14 browser cases passed across desktop and mobile Chromium in two batches. The first batch passed 12 cases covering navigation, booking, rescheduling, cancellation, administrator request review, gallery uploads and favorites. Business operations reached the API rate limit when run last from the shared local IP. Both operations cases passed in a separate batch with fresh fixtures and the existing rate limit.

With API writes stopped, a custom-format PostgreSQL 17 dump restored into a separate local database. The source and restore each contained 44 migrations, 7 locations, 25 services, 4 bookings, no erasure markers and 2 exclusion constraints. Production host verification, manual screen-reader testing, live data retention and processor handling remain launch gates.


## Local first platform administrator

Migration 0044 applied to the existing local stack. The sole verified local identity matched the existing Clerk Development identity and its verified primary address. Browser verification used a short-lived sign-in ticket for that identity. Before the grant the signed-in account received HTTP 403 on platform analytics. The bootstrap granted one role and wrote one audit event. Repeating it left one administrator and one audit event, and an unknown ID was rejected. Chromium rendered the platform dashboard and business metrics for the same authenticated identity. Analytics and platform settings returned HTTP 200. Both temporary verification sessions were revoked.

All 76 PostgreSQL-backed tests passed on a fresh disposable database. The added regression verifies HTTP 401 for guests and HTTP 403 for both a dedicated consumer with no business memberships and a business owner on analytics, customer administration and platform settings. It also verifies HTTP 403 on settings writes by both signed-in roles. Lint and type checking passed. Production configuration and deployment were outside this work.

## Render Free preview image

The single-service image built from Dockerfile.render and ran locally against disposable PostgreSQL 17 with Clerk Development configuration. Checks covered HTTP 200 for health, the salon SPA, its built script and the demo catalog. Guest administrator access returned 401. Missing API routes and assets returned 404. A restart preserved all 45 migrations and the three fictional salons. Lint and type checking passed. The Render-hosted service has yet to be deployed and verified.

## Marketplace category registration

Migration 0045 adds ten marketplace categories without loading demo salons. A clean PostgreSQL database had ten categories and zero locations before seeding. A separate legacy fixture verified that existing Spa and Hautpflege locations retain valid category assignments after consolidation. All 77 PostgreSQL-backed tests passed, including multi-category onboarding, filtering, counts, validation and editing. Signed-in desktop and mobile Chromium registered a fictional business with two categories and verified both were retained in its profile. Lint, type checking and the Docker build passed.

## Business gallery and image assignments

Migration 0046 adds optional cover, service and inventory photo assignments. Galleries accept up to ten new uploads per location, with size and dimension limits validated by the server. All 77 PostgreSQL-backed tests passed. The gallery regression covers upload rejection, authorization, the concurrent ten-photo limit, assignment projections, publication boundaries and automatic clearing on deletion. Signed-in desktop and mobile Chromium verified the Gallery navigation, assigning one uploaded 1280 × 720 image to a cover, service and product, then rendering it on the public card and profile, the public service and the private inventory row. Lint, type checking, API generation and the Docker application build passed.

## Homepage gallery and online booking start controls

Migration 0047 adds platform homepage image storage and service-specific hidden starts. All 78 PostgreSQL-backed tests passed. Coverage verifies administrator-only image management, public access only after placement, cleanup on deletion, tenant access checks for start switches, repeatable updates and server rejection of a booking at a hidden start.

Signed-in desktop and mobile Chromium both verified that picking a date loads available times automatically, a business can hide and restore a start in booking settings, and a platform administrator can publish an image for the homepage hero and the Friseure tile. A guest browser verified both published placements. Lint, type checking and the Docker application build passed.

## Administrator palette preview

Migration 0048 adds a persistent palette choice defaulting to classic. All 79 PostgreSQL-backed tests passed, including guest and non-admin write denial, stale update rejection, publication and rollback. Desktop and mobile Chromium verified that preview stays in the administrator's browser, discard restores the active theme, save changes a guest browser's search button to the requested cobalt, and switching back restores classic. Lint, type checking and the Docker application build passed.

## Booking preview feedback

All 79 PostgreSQL-backed tests passed. Booking tests verify stale overlapping start rejection for the same professional, the active appointment count and projected value, staff cancellation, German confirmations, English cancellations and the Resend request shape using a mocked provider. Desktop and mobile Chromium verified location-local time only, the service-to-professional-prices link, the workspace appointment summary, and persisted booking email preferences. Lint, type checking and the Docker application build passed. Live email delivery requires a configured provider and was not exercised.


## 2026-12-16 · Phase 1A

- `pnpm run typecheck`, `pnpm run lint` und der Vite-Produktionsbuild waren erfolgreich.
- `pnpm test` mit isoliertem PostgreSQL 17, allen bestehenden Migrationen und synthetischen Testdaten ergab 79 bestandene Tests in sechs Dateien. Die Regression prüft die primäre verifizierte Clerk-Adresse vor einer sekundären Adresse sowie den Abgleich eines veralteten lokalen Profils.
- Chromium mit gebautem CSS und derselben synthetischen langen Kontaktadresse wie in Phase 0 zeigte bei 390, 768, 1024 und 1440 px jeweils 0 px Textüberlauf und keine zusätzliche Dokumentbreite.
- Das verwaltete Clerk-Development-Formular meldete die aktuelle Mindestlänge von 15 Zeichen auf Deutsch. Nach der Validierung war das Feld wieder editierbar, die Adresse blieb erhalten und das korrigierte Passwort führte ohne Reload zur Verifizierung. Clerk wies einen falschen Testcode mit HTTP 400 ab. Ein abgelaufener Code wurde nicht geprüft. Der Test verwendete eine reservierte Adresse und schloss die Registrierung nicht ab.
- Die E-Mail-Suite prüfte lokale Capture-Dateien für Buchung, Umbuchung und Betriebsstorno, Deduplizierung, Wiederholung nach Transportfehler sowie den Versandauftrag beim Kundenstorno. Der Resend-Aufruf wurde simuliert. Die Zustellung in der gehosteten Umgebung wurde nicht geprüft.


## 2026-12-16 · Phase 1B · Nur-Lese-Vorschau

- TypeScript, Lint und der Vite-Produktionsbuild waren erfolgreich.
- 80 Tests in sechs Dateien bestanden mit isoliertem PostgreSQL 17 und Migration 0052. Die API-Regression prüft Zugriff für Plattformadmins, Ablehnung von Gästen und Nicht-Admins, unveränderte Identität, Mitgliedschaften und Favoriten, Klassifizierung, Cursorgrenze und fehlende Provisionierung unbekannter Identitäten.
- Die SQL-Migration wurde zusätzlich auf einer synthetischen Altzeile erprobt. UUID und externe Identität blieben erhalten, `account_domain` war NULL. Ein angemeldeter Chromium-Durchlauf als temporärer Plattformadmin verifizierte die Vorschau gegen eine isolierte lokale PostgreSQL-Datenbank. Die API antwortete mit HTTP 200 und Cache-Control: no-store. Die Anzeige unterschied ein Mischkonto mit einem Favoriten von einem geschäftlichen Prüffall mit verknüpftem Mitarbeiterprofil. Ein Vorher-Nachher-Abgleich der synthetischen Konten, Mitgliedschaften, Favoriten und Mitarbeiterprofile war identisch. Screenshot: generated-artifacts/beautyhub-kontentrennung-admin.png.

- In einer weiteren isolierten Probe konnten sich zwei Clerk-Development-Testkonten mit getrennten verifizierten E-Mail-Adressen in unabhängigen Chromium-Sitzungen anmelden. Die App ordnete sie verschiedenen internen UUIDs zu. Eine anschließend zurückgerollte SQL-Transaktion übertrug im Test zwei Firmenrollen und eine Mitarbeiterzuordnung mit unveränderter Profil- und Standort-ID. Der private Favorit blieb beim Quellkonto. Nach dem Rollback waren die verglichenen Konten, Mitgliedschaften, Mitarbeiterzuordnungen und Favoriten identisch mit dem Ausgangszustand. Die temporären Clerk-Testkonten wurden entfernt. Die Probe testete keine produktive Umstellungsroutine.


## 2026-12-16 · Render-Pilot und Kontopaar-Prüfung

- Browser, Render-Vorschau, angemeldeter Plattformadmin. Die Kundenverwaltung und der Abschnitt Kundensperren waren sichtbar. Die Kontenmigrationsvorschau fehlte. Kein Schreibvorgang ausgeführt.
- Isoliertes PostgreSQL 17 mit Migration 0052 und drei synthetischen Konten. Das Nur-Lese-SQL meldete eine fehlende aktive Firmenmitgliedschaft und identische Quell- und Zielkonten als Sperrgründe. Ein Aufruf mit einem Nicht-Admin als ausführender Identität schlug fehl.


## 2026-12-16 · Phase 2 · Tarifrechte

- Vollständiger Typecheck und 81 Tests in sechs Dateien mit isoliertem PostgreSQL 17 erfolgreich.
- Migration 0053 an einer Organisation vor und einer nach dem Migrationszeitpunkt geprüft. Nur die Bestandsorganisation erhielt das dauerhafte Bestandsschutzmerkmal.
- API-Regression prüft Starter-Ablehnung, Bestandszugriff im Starter-Tarif, Enterprise-Zugriff und Fremdmandanten-Ablehnung für Kampagnen, Vorlagen und Treueprogrammverwaltung. Die bestehende Prüfung paralleler Standortanlage bleibt aktiv.

- Mitarbeitendenauswertung: Typecheck und 81 Tests erneut erfolgreich. Der direkte API-Test prüft Starter mit Standortbericht und leerer Mitarbeitendenliste, Zugriff über Bestandsschutz sowie die Ablehnung eines Fremdmandanten. Der bestehende Berichtstest prüft weiterhin die berechneten Kennzahlen.

- Standortanalyse und CSV: 81 Tests erfolgreich. Die API-Prüfung deckt Exportfreigabe, Starter- und Fremdmandanten-Ablehnung sowie Einzelauswertung und gemeinsame Auswertung mehrerer Standorte ab.


## 2026-12-16 · Phase 2 · CRM-Filialzugriff

- Direkte API-Regression mit isoliertem PostgreSQL 17: Starter verweigert neue Freigaben, der bisherige CRM-Zugriff des Inhabers bleibt erhalten, eine Fachkraft kann sich nicht selbst freischalten und ein fremder Standort wird abgelehnt. Nach Freigabe erscheinen ausschließlich Kontakte der ausgewählten Filiale. Nicht zugeordnete Profile, fremde Filialkontakte, Notizen und Dokumente sind ausgeschlossen. Änderungen durch Mitarbeitende werden abgelehnt. Widerruf beendet den Zugriff.


## 2026-12-16 · Phase 2 · Mehrere CRM-Filialfreigaben

- PostgreSQL-Test zur Migration 0055: Eine Freigabe mit dem alten Primärschlüssel bleibt nach dem Wechsel erhalten. Dieselbe Mitgliedschaft kann anschließend eine zweite Filialfreigabe erhalten.
- Die API-Regression prüft zwei gleichzeitig gültige Freigaben, parallele und wiederholte Zuweisung, filialgenaue Audit-Einträge, den gezielten Widerruf sowie die Sperre nach Entzug der letzten Freigabe.


## 2026-12-16 · Phase 2 und 3 · Besuchsfilter und Ortsvorschläge

- 83 Tests in sechs Dateien mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind Starter-Ablehnung und Bestandsschutz für den Besuchsfilter sowie mehrdeutige PLZ, Deduplizierung, Ausschluss unveröffentlichter Standorte, leere Treffer und ungültige Eingaben. Abschließender vollständiger Typecheck erfolgreich. Die neuen Auswahlfelder wurden nicht im Browser abgenommen.


## 2026-12-16 · Phase 3 · Adressen, Entfernung und Galerievorschau

- Chromium mit isoliertem Docker-Stack, Demokatalog und temporärem Clerk-Development-Konto: Stadt ausgewählt, Suchlink kontrolliert, PLZ-Vorschlag übernommen und manuelle Eingabe ohne Treffer geprüft.
- Vollständiger Typecheck und 85 Tests in sechs Dateien mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind Sortierung und Radius, Ausschluss von Entwürfen und fehlenden Positionen, Gebäudefilter und gebundene Bestätigung mit synthetischer Providerantwort, Galerielimit, Reihenfolge, Foto- und Mandantengrenzen. Ein separater PostgreSQL-Test bestätigt, dass alte Galerien ihre bisherige Sichtbarkeit behalten und neue Standorte mit leerer Auswahl beginnen. Kein externer Geoapify-Aufruf mit einem Live-Schlüssel.

- Browserprüfung nach Neubau: Geocoder-Fallback ohne Schlüssel, Upload zweier Bilder mit Auswahl und geänderter Reihenfolge sowie Umkreissuche mit simulierter Standortfreigabe und Luftlinienanzeige in Chromium erfolgreich. Temporäres Clerk-Testkonto nach dem Lauf entfernt.


## 2026-12-17 · Phase 3 und 4 · Profile, Pakete und Tariffreigaben

- Vollständiger Typecheck und 86 Tests in sechs Dateien mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind Übereinstimmung der Bewertungszusammenfassungen nach Moderation, öffentliche Sichtbarkeit aktiver Angebote am passenden Standort, Admin-Schutz, idempotente Tarifvergabe ohne Abrechnung, Bestandsschutz und dessen ausdrückliche Ablösung.
- Chromium mit isoliertem Docker-Stack prüfte Suchnavigation, Profilwechsel, Leistungsgruppen, die Anzeige ohne Bewertungen, den Buchungsanker und die Scrollposition nach Browser-Zurück. Keine Browserabnahme des neuen Adminformulars, kein Render-Deploy.


## 2026-12-17 · Phase 4 · Mehrleistungs-Pakete

- Vollständiger Typecheck und 87 Tests in sechs Dateien mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind Standort- und Mandantengrenzen, passende Varianten und deren Archivierung, Veröffentlichungszustand, Centbeträge, Puffer, Preisänderung und das Weglassen einer Ersparnis bei höherem Paketpreis oder mitarbeiterabhängiger Preisbasis.

- Chromium mit isoliertem Docker-Stack und temporärem Clerk-Development-Konto: Ein Inhaber legte am Teststandort zwei Leistungen an, speicherte das Bündel, veröffentlichte es und prüfte im öffentlichen Profil 80,00 EUR Einzelpreise, 65,00 EUR Paketpreis und 15,00 EUR Ersparnis. Das synthetische Clerk-Konto wurde nach dem Test entfernt.


## 2026-12-17 · Phase 4 · Paket-Warenkorb

- Vollständiger Typecheck und 87 Tests in sechs Dateien mit isoliertem PostgreSQL 17 erfolgreich. Die API-Regression prüft buchbare Tage für Paketpositionen, einen realen angebotenen Slot inklusive Puffer, den serverseitigen Paketpreis nach Änderung sowie Ablehnung fehlender Pakete und gemischter Eingaben.

- Chromium mit temporärem Clerk-Testkonto: Aus dem veröffentlichten Angebot in den Warenkorb gewechselt und 65,00 EUR Paketpreis geprüft. Nach Entfernung war die zuvor ausgewählte Einzelleistung wieder aktiv und zeigte 50,00 EUR. Das temporäre Clerk-Konto wurde entfernt.


## 2026-12-17 · Phase 4 · Gutscheinvorschau

- Vollständiger Typecheck und 87 Tests mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind 65 EUR minus 10 EUR, Zahlbetrag null mit rechnerischem Wertgutscheinrest, abgelaufene und eingelöste Codes, Fremdmandanten, personengebundene Treuegutscheine, Preiswechsel und unveränderte Gutscheindaten nach wiederholter Vorschau.

- Chromium mit temporärem Clerk-Testkonto: Termin im Paket-Warenkorb gewählt, Gutschein geprüft, 55,00 EUR als voraussichtlichen Zahlbetrag bestätigt und den Gutschein aus der Vorschau entfernt. Das Testkonto wurde nach dem Lauf entfernt.


## 2026-12-17 · Phase 4 · Verbindlicher Paket-Checkout

- Vollständiger Typecheck und 87 Tests mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind Rollback nach geändertem Zahlbetrag, konkurrierende Buchungen mit einem Wertgutschein, identische Wiederholung, gespeicherte 10 EUR Restguthaben, erneute Teilverwendung und Kassenabgleich bei 0 EUR Forderung.
- Chromium mit isoliertem Docker-Stack und temporärem Clerk-Testkonto: 65 EUR Paket mit 75 EUR Wertgutschein gebucht, 0 EUR vor Ort in der Bestätigung und 10 EUR verbleibendes Guthaben über die Kassen-API überprüft. Der Test verwendete die bestehende simulierte Zahlungsmethode.


## 2026-12-17 · Phase 4 · Gutscheingutschrift

- Vollständiger Typecheck und 87 Tests mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind voller und teilweiser Ausgleich, Wiederöffnung eines ausgeschöpften Gutscheins, parallele Stornos unterschiedlicher Termine, wiederholte Kunden- und Betriebsstornos, Gutschrift im Zahlungsverlauf und der Ausschluss von Einmalrabatten.

- Chromium mit isoliertem Stack: 65 EUR Paket per 75-EUR-Wertgutschein gebucht, fristgerecht im Kundenkonto storniert und anschließend 65 EUR Gutschrift im Zahlungsverlauf sowie wieder 75 EUR verfügbares Guthaben in der Kassen-API geprüft. Das temporäre Clerk-Testkonto wurde entfernt.


## 2026-12-17 · Phase 4 · Zahlungsoptionen und E-Mail-Abnahme

- Vollständiger Typecheck und 87 Tests mit isoliertem PostgreSQL 17 erfolgreich. Geprüft sind offene Vor-Ort-Zahlung, Teilzahlung, Gutschein ohne Zahlungseingang, erfasste simulierte Restzahlung und Erstattung, Ablehnung überhöhter Beträge und Fremdmandanten sowie wiederholte Requests.
- Paket-E-Mails in deutscher und englischer Sprache in der Outbox geprüft und lokal erfasst. Abgedeckt sind einmalige Buchungsbestätigung, Gutscheinabzug, offener Betrag, Stornogebühr, Gutschrift und stornierter Kalenderanhang. Der vorhandene Worker-Regressionstest prüft Versandfehler und Retry. Kein Versand an echte Kunden und keine Prüfung eines Live-Providers.

- Chromium nach gezielter Cache-Aktualisierung: bestätigte Paketbuchung mit 0 EUR offen, Storno, Anzeige der 65-EUR-Gutschrift im aktualisierten Kunden-Zahlungsverlauf und weiterhin separater Termin- und Zahlungsstatus erfolgreich. Isolierter Docker-Stack, synthetisches Clerk-Testkonto.

### Management Center · Zahlungsampel · 20. Dezember 2026

Migration 0077 auf einer isolierten lokalen PostgreSQL-17-Testdatenbank angewandt. Zwei gezielte API-Tests erfolgreich, einschließlich Demo-/CSV-Regression. Geprüft wurden unbekannte Fälligkeit, 6 und 7 Tage, 29 und 30 Tage, der CSV-Export, Rollenprüfung, doppelte Rechnungsnummern und die wiederholte Zahlungsbestätigung mit unverändertem Auditvermerk. Nach Begleichung der ältesten Rechnung zeigt die Ampel die nächste offene Rechnung. Typprüfung für Bibliotheken, API und Frontend bestanden. Kein Browserlauf, kein Live-Versand, kein Render-Deployment.

### Management Center · Vorschau-Vorbereitung · 20. Dezember 2026

Alle 58 Stage-2-Integrationstests in separatem lokalem PostgreSQL 17 nach Migration und synthetischem Katalog-Seed bestanden. Darunter Rollen, Sperrung, Audit, Support-Übergaben und Zahlungsampel bei 7 und 30 Tagen einschließlich der Zahlungsbestätigung per API. API- und Frontend-Typprüfung bestanden. Bootstrap-Guards mit künstlichen Verbindungsdaten geprüft. Die lokale Standardausführung lehnt externe Ziele ab, und der Vorschau-Modus lehnt einen abweichenden Host ab.

Im lokalen Browser war eine andere Clerk-ID aktiv als die verifizierte und lokal freigeschaltete Owner-ID. Die Fehlermeldung zeigt jetzt das aktive Konto und auf Anfrage dessen Konto-ID. Die Sichtprüfung beider Anzeigen mit dem echten Owner und die Zahlungsbestätigung der roten Browser-Testrechnung stehen noch aus. Keine Render-Verbindung, kein Deployment und keine Einladungen im Rahmen dieser Prüfung.

### Management Center · Browserabnahme · 20. Dezember 2026

Lokalen Plattform-Owner auf die korrigierte, verifizierte Clerk-Development-Identität umgestellt und den bisherigen internen Zugang deaktiviert. Beide Änderungen wurden im Auditverlauf erfasst. Im angemeldeten Browser zeigte QA-ORANGE-7 einen orangefarbenen Punkt bei 7 Tagen und QA-RED-30 einen roten Punkt bei 30 Tagen Überfälligkeit. QA-RED-30 über die Oberfläche als bezahlt markiert. Danach erschien ein grauer Punkt mit „Keine offene Rechnung erfasst“. Das Ergebnis blieb nach Neuladen erhalten. QA-ORANGE-7 blieb offen und orange. Kein Render-Deployment und keine Änderungen an der Render-Datenbank.

### Customer registration diagnostics · 21 December 2026

The account page now explains missing terms acceptance in German and English. An integration test with the Clerk identity boundary mocked verifies that missing acceptance blocks profile creation and booking, writes no customer record, and allows the same verified identity to initialize a consumer profile after Clerk reports acceptance. API and frontend type checks passed. The full suite passed 98 tests across six files on isolated PostgreSQL 17 with the synthetic seed and local Clerk Development configuration. This checks the application guard. Live Clerk registration and the colleague's preview booking failure remain unverified. No Render deployment or settings changes.

## Lokale Browser-Abnahme zur kompakten Terminvergabe

Der Desktop-Chromium-Test lief mit zwei echten Clerk-Development-Kundensitzungen, einem synthetischen Betrieb mit fünf qualifizierten Fachkräften und einer separaten PostgreSQL-Datenbank. Ohne Präferenz erschien jede Uhrzeit einmal. Zwei Kunden bestätigten denselben Start parallel und erhielten unterschiedliche Fachkräfte. 09:00 blieb für freie Fachkräfte buchbar. Die gezielte Auswahl zeigte ausschließlich Zeiten der ausgewählten Fachkraft. Der Folgetermin um 09:50 Uhr nach 45 Minuten Behandlung und fünf Minuten Nachbereitung ließ sich bei derselben Fachkraft erfolgreich buchen. Der Teststack und die temporären Clerk-Konten wurden entfernt. Kein Render-Deployment.

## Buchung und Betriebseinrichtung

Lokale Chromium-Abnahme mit temporären Clerk-Development-Konten und isolierter PostgreSQL-Datenbank. Geprüft wurden das Anmeldeziel von Kund:innen und Betriebsinhaber:innen, identische Starter- und Professional-Preise auf öffentlicher Preisseite und im Betriebsbereich, der Statusfilter in der Tagesansicht, FAQ, mobile Ansichten bei 360 Pixeln sowie der Cookie-Hinweis in einem neuen Tab. Die vier vorhandenen Cookie-Browsertests bestanden auf Desktop und Mobilgeräten. 101 automatisierte Tests bestanden einschließlich Tarifmigration, externer Terminalzahlung und Ausschluss echter Empfänger- und Nachrichtendaten im Resend-Simulationsmodus. Der Resend-HTTP-Aufruf wurde dabei simuliert. Kein Render-Deployment.

Für die lokale No-Show-Simulation `BEAUTYHUB_SIMULATE_NO_SHOW_CHARGES=1` setzen. Beim Markieren eines berechtigten Online-Termins mit hinterlegter Test-Zahlungsmethode als **Nicht erschienen** wird die Testgebühr einmal im Buchungsverlauf erfasst. Der Regressionstest bestätigt auch bei zwei gleichzeitigen Statusanfragen genau ein Testereignis. Die Simulation erzeugt keinen Zahlungseingang. Reguläre Terminzahlungen werden vor Ort angenommen und im Termin über **Zahlungen → Kartenzahlung → Zahlung erfassen** verbucht.

Für einen Resend-Provider-Test lokal `BEAUTYHUB_BOOKING_EMAIL_MODE=resend-test` und `RESEND_API_KEY` in der ignorierten `.env` setzen. Compose reicht diese Werte an die API weiter. Der Modus ersetzt Empfänger und gesamten Nachrichteninhalt durch feste Testdaten. Ein Resend-Schlüssel ist lokal derzeit nicht eingetragen. Der reguläre lokale Aufzeichnungsmodus bleibt `capture`. Abschlussprüfung mit 101 erfolgreichen Tests, TypeScript und ESLint.

## Lokale Abnahme der automatischen Stripe-Testverlängerung

Migration 0084 ergänzt ein separates Verlängerungsjournal. Bei neuen Betriebsanträgen kann die monatliche Testverlängerung während der ersten Zahlungseinrichtung ausdrücklich autorisiert werden. Bestehende Zahlungseinrichtungen erhalten keine Zustimmung durch die Migration. Preis und Zahlungsmethode stammen aus der bestätigten Einrichtung. Änderungen oder Kündigung des Tarifs beenden diese Autorisierung. Der lokale Schalter BEAUTYHUB_STRIPE_TEST_RENEWALS=1 setzt Stripe-Testschlüssel und eine Loopback-Adresse voraus. Der Schalter ist standardmäßig aus.

- Isoliertes PostgreSQL und echte Stripe Sandbox mit zwei synthetischen Testkunden. Ein erfolgreicher Stripe-Intent über 39,99 € Testbetrag verlängerte die Laufzeit. Ein Stripe-Intent mit absichtlich abgelehnter Testkarte blieb fehlgeschlagen und ließ das Periodenende unverändert.
- Pro Testperiode entstand trotz paralleler Worker-Aufrufe nur ein Stripe-Intent. Vor dem Opt-in und bei einer Wiederholung nach Abschluss wurde kein weiterer Intent erstellt. Die synthetischen Stripe-Kunden wurden gelöscht. Die isolierte Datenbank wurde entfernt.
- Die lokale automatisierte Suite bestätigt zusätzlich die Verarbeitung wiederholter signierter Webhooks und den Erhalt der Bestandsabos. 101 Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.
- Eine endgültige Ablehnung führt zu keinem automatischen neuen Abbuchungsversuch. Eine erneute Autorisierung oder Aktualisierung der Zahlungsmethode nach einer Ablehnung ist im Verlängerungsablauf noch nicht enthalten.

## Stripe Sandbox · Erneute Autorisierung einer fehlgeschlagenen Abo-Verlängerung

Unter **Meine Betriebe → Organisation → BeautyHub-Geschäftstarif** kann der ursprünglich autorisierende Betriebsinhaber nach einer Testablehnung über **Bei Stripe neu autorisieren** eine andere Karte oder SEPA angeben. BeautyHub validiert beim lokalen Checkout-Rücksprung die erfolgreiche, für spätere Abbuchungen bestimmte Einrichtung sowie Sandbox-Kunde, Zahlart, Betrieb und offene Testperiode. Erst nach Stornierung des alten PaymentIntent wird derselbe offene Testbetrag mit neuer Versuch-ID erneut eingezogen. Die Laufzeit verlängert sich erst nach bestätigtem Zahlungseingang. Die erneute Einwilligung wird im Auditverlauf erfasst.

Abnahme mit einer separaten lokalen PostgreSQL-Datenbank und echtem Stripe Sandbox Checkout in Chromium. Ein synthetischer Kunde erhielt eine Ablehnung beim ursprünglichen Einzug. Im Stripe-Formular wurde eine Mastercard-Testkarte neu autorisiert. Der lokale Test-Harness verarbeitete den Rücksprung zweimal parallel. Stripe stornierte den alten Versuch. Genau ein neuer PaymentIntent über 39,99 € Testbetrag war erfolgreich und BeautyHub verlängerte die Laufzeit genau einmal. Eine weitere Wiederholung löste keinen Einzug aus. Die Testsuite prüft zusätzlich verweigerten Zugriff durch ein fremdes Konto und alte signierte Webhooks. Der synthetische Stripe-Kunde und die lokale Testdatenbank wurden entfernt. Kein Render-Deployment.

### Den Test auf diesem PC wiederholen

Das lokale Skript `.local/clerk-qa/test-renewal-recovery.ps1` verwendet die bereits hinterlegten Stripe-Testschlüssel, Docker, Chromium und eine neue temporäre Datenbank. Starte es aus dem Projektordner mit `pwsh -NoProfile -File .local/clerk-qa/test-renewal-recovery.ps1`. Im Stripe-Sandbox-Dashboard findest du den abgelehnten und den erfolgreichen Testvorgang unter **Payments**. Das Skript benötigt keine neue Stripe-Sandbox und kein zusätzliches BeautyHub-Konto.

Für einen manuellen App-Test müssen Stripe-Dashboard, CLI und die Testschlüssel in der lokalen ignorierten `.env` dieselbe Sandbox verwenden. `stripe login list` zeigt die aktive Sandbox, `stripe switch` wechselt sie bei Bedarf. Die App-URL muss auf den Port des lokalen Stacks zeigen. Aktiviere `BEAUTYHUB_STRIPE_TEST_RENEWALS=1` nur für den separaten Teststack. Für einen Webhook-Test den Stripe-CLI-Listener am vorhandenen Endpunkt `/api/webhooks/stripe-test-applications` starten und seinen Signaturschlüssel lokal hinterlegen.

## Stripe Sandbox · Kundenkarte und gesonderte No-Show-Einwilligung

Migration 0086 speichert die technische Stripe-Zahlungsmethodenreferenz sowie die buchungsbezogene Einwilligung mit Betrag, Zeitstempel und Textversion. Der Schalter BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS=1 aktiviert die Funktion nur mit Stripe-Testschlüsseln und einer lokalen App-Adresse. Checkout läuft direkt bei Stripe. BeautyHub speichert keine Kartennummer oder Prüfnummer. Die Einwilligung zur konkreten Gebühr wird separat bei der Buchung eingeholt.

- Lokaler Ende-zu-Ende-Test in Chromium mit temporären Clerk-Development-Konten, isoliertem PostgreSQL und echter Stripe Sandbox. Eine Mastercard-Testkarte wurde in **Mein Konto → Zahlungsmethoden** hinterlegt und nach dem Stripe-Rücksprung als aktiv angezeigt.
- Bei einer möglichen Ausfallgebühr von 25,00 € blieb die Buchung ohne separates Häkchen gesperrt. Die API lehnte fehlende Zustimmung und einen abweichenden Betrag mit HTTP 412 ab. Die bestätigte Buchung enthielt 2.500 Cent, den Zeitpunkt und die Version der Zustimmung.
- Nach Kartenhinterlegung, gültiger Buchung und Übernahme des Status **Nicht erschienen** gab es für den Testkunden keinen Stripe PaymentIntent. Der Testkunde bei Stripe, temporäre Clerk-Konten und die isolierte Testdatenbank wurden entfernt. Kein Render-Deployment.

## Stripe-Kundenkarte für die Render-Vorschau

Das frühere lokale Setup bleibt verfügbar. Für die spätere Aktivierung auf Render werden `BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS=1` und `BEAUTYHUB_STRIPE_TEST_CUSTOMER_CARDS_PREVIEW_ORIGIN=https://beautyhub-qxmx.onrender.com` im Vorschau-Dienst gesetzt. Die Stripe-App-URL und die von Render gesetzte Dienst-URL müssen mit dieser HTTPS-Origin übereinstimmen. Die vorhandenen Sandbox-Schlüssel bleiben Voraussetzung.

- Lokales Chrome mit Clerk Development und Stripe Sandbox. Eine Mastercard-Testkarte wurde hinterlegt. Eine zuvor gespeicherte simulierte Zahlungsart war im Stripe-Modus ausgeblendet und wurde für eine Buchung abgewiesen.
- Fehlende Zustimmung und falscher Gebührenbetrag führten zu HTTP 412. Eine bestätigte Buchung speicherte den exakten Betrag mit Zeitstempel und Textversion.
- Im Stripe-Sandbox-Konto war für den Testkunden nach Kartenhinterlegung, Buchung und Statuswechsel zu „Nicht erschienen“ kein PaymentIntent vorhanden.
- 106 automatisierte Tests und die Typprüfung bestanden. Die neue Konfigurationsprüfung deckt Loopback, die exakt freigegebene Render-Origin, abweichende URLs und Live-Schlüssel ab. Die Render-Vorschau wurde nicht bereitgestellt.

## Selbstlöschung und Betriebsstilllegung

- Die additive Migration 0092 wurde gegen eine separate lokale PostgreSQL-Datenbank ausgeführt.
- Der Integrationstest prüft die Ablehnung ohne frische Anmeldung, die sofortige Sperre des gelöschten Privatkontos, den dauerhaften Clerk-Löschauftrag und den CSV-Export ohne Kontokennung.
- Der Test prüft die Ablehnung für fremde Betriebsnutzer, die sofortige Sperre des Betriebsdashboards und die Entfernung aus dem öffentlichen Auftritt. Nur der Plattform-Owner kann die Termine bearbeiten. Der Abschluss mit offenen Terminen und eine wiederholte Stornierung werden abgelehnt. Der aufgelöste Termin und die interne Freigabe bleiben nachvollziehbar.
- Clerk wurde an der Identitätsgrenze simuliert. Ein echter Clerk-Löschvorgang, Live-E-Mail-Versand und Stripe-Erstattungen waren nicht Teil der Prüfung. Kein Render-Deployment.

### Lokale Browser-Abnahme mit Clerk Development

- Chromium gegen `http://localhost:18194` verwendete drei neu angelegte Clerk-Development-Konten für Privatkunde, Betriebsinhaber und Plattform-Owner. Das Backend lief mit einer separaten lokalen PostgreSQL-Datenbank.
- Privatkonto unter **Mein Konto → Deine Daten**. Abbrechen ließ das Konto aktiv (Profil-API HTTP 200). Die anschließende Bestätigung mit freiwilligem Grund meldete HTTP 204. Die Profil-API wies den weiteren Zugriff mit HTTP 401 ab. Die echte Clerk-Backend-API bestätigte nach dem Hintergrundlauf HTTP 404 für genau dieses Testkonto.
- Betriebsinhaber unter **Meine Betriebe → Organisation**. Die Bestätigung führte zur Ansicht **Betrieb stillgelegt**. Das zuvor erreichbare öffentliche Profil meldete HTTP 404. Der vorhandene bestätigte Termin blieb bestehen. Der Betriebsinhaber erhielt beim Zugriff auf das Management Center HTTP 403.
- Plattform-Owner unter **Stilllegungen und Löschfeedback**. Der CSV-Download startete. Der Abschluss war mit offenem Termin in der Oberfläche ausgeblendet und wurde von der API mit HTTP 409 abgewiesen. Der Termin wurde einzeln storniert und blieb mit diesem Status gespeichert. Der Abschluss wurde nach Bestätigung der Abwicklung mit HTTP 204 quittiert und im Verlauf der abgeschlossenen Fälle angezeigt.
- Die Testkonten und zugehörigen lokalen Testdaten wurden bereinigt. Der verwendete Termin war als manueller Gasttermin angelegt. Zustellung einer Storno-E-Mail und externe Erstattungen waren daher nicht Teil dieser Browser-Abnahme. Kein Render-Deployment.

## Betriebsdashboard und Galerietexte

- Das sichtbare Zeilenumbruch-Artefakt in der Terminübersicht wurde entfernt. Galerie und Preisseite unterscheiden sechs Uploads pro Standort und vier öffentlich auswählbare Galeriefotos.
- Der Mitarbeitenden-Audit zeigt fünf Einträge je Seite. Ein zusätzlicher Datensatz signalisiert, ob eine ältere Seite verfügbar ist. Der Integrationstest prüft Sortierung, Seitenwechsel ohne Überschneidung und die bestehende Rollenprüfung.
- Lokal mit PostgreSQL geprüft. 107 Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Adressvorschläge für Betriebsstandorte

- Lokales Chromium mit Mobil-Viewport und temporärem Clerk-Betriebsinhaber. Nach Eingabe von PLZ und Straßenfragment übernahm die Auswahl Straße, Ort und Stadtteil ohne Kartenposition. Ein eindeutiger Treffer mit Hausnummer übernahm die Koordinaten. Beim Speichern akzeptierte das echte lokale Backend die signierten Koordinaten und PostgreSQL speicherte sie mit Gebäudequalität.
- Eine Änderung der Straße verwarf die zuvor übernommenen Koordinaten. Bei simulierter Nichterreichbarkeit blieb die Adresse manuell bearbeitbar. Die Testdaten und das Clerk-Testkonto wurden bereinigt.
- Ohne lokal konfigurierten Geoapify-Schlüssel nutzte der Browser synthetische Antworten. Der Backend-Test prüfte an der Provider-Grenze die PLZ-Filterung, mehrdeutige Gebäude, Signatur und Ausfall. 108 automatisierte Tests, Typprüfung und ESLint bestanden. Kein Render-Deployment.

## 0-Euro-Demo für Betriebsanträge

- Migration 0093 im isolierten lokalen Stack angewendet. Im Chromium-Browser mit temporären Clerk-Development-Konten setzte der Plattform-Owner die Demo-Standarddauer auf neun Tage. Preisseite und Betriebsantrag zeigten dieselbe Dauer. Der Erstantrag wurde mit Demo-Tarif gespeichert, per internem Link eingeladen und als Vollantrag ohne Einrichtung einer Zahlungsmethode eingereicht.
- Der Plattform-Owner gab für den Antrag Starter frei. Das Dashboard zeigte neun verbleibende Tage. Die Tarif-API wies Marketing als Upgrade aus. Der freigegebene Betrieb hatte keinen Zahlungsvorgang.
- Das Ende der Demo wurde in der isolierten Testdatenbank simuliert. Der zuvor sichtbare Standort war öffentlich nicht mehr erreichbar. Der Inhaber fragte Business an und die Auswahl erschien im Management Center. Die Datenbank enthielt weiterhin weder einen Zahlungsvorgang noch ein kostenpflichtiges Abo.
- Die Testkonten, die befristete Testeinstellung und der Testbetrieb wurden bereinigt. Test-E-Mails liefen im Capture-Modus. 108 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## 7 Tage kostenlose Kündigung und monatlicher Abrechnungstag

- Migration 0094 ergänzt die Abrechnungsdaten additiv. Neue Testautorisierungen verwenden das Verfahren bei `BEAUTYHUB_STRIPE_TEST_SCHEDULED_BILLING=1` mit lokaler Stripe-Sandbox-Origin. Verlängerungen setzen die separate Zustimmung sowie `BEAUTYHUB_STRIPE_TEST_RENEWALS=1` voraus. Für die lokale SEPA-Vorabinformation wird `BEAUTYHUB_BOOKING_EMAIL_MODE=capture` verwendet.
- Sieben Tage ab Admin-Freigabe kann der Inhaber ohne Belastung kündigen. Danach bleibt die Erstzahlung fällig und die Verlängerung wird gestoppt. Die bestehende Freigaberegel für Veröffentlichung bis zur bestätigten Erstzahlung gilt weiterhin.
- Mastercard und SEPA in der echten Stripe-Sandbox gegen isoliertes lokales PostgreSQL geprüft. Die Anwendungsuhr wurde bis zur Fälligkeit simuliert. Vor dem Fälligkeitstermin gab es jeweils null PaymentIntents. Trotz paralleler Ausführungsversuche entstand je Methode genau ein erster PaymentIntent. Mastercard meldete Erfolg. Eine weitere simulierte Monatsfälligkeit führte zu genau einer Verlängerung am individuellen Kalendertag. SEPA blieb nach Einreichung in Bearbeitung.
- Für SEPA wurde die erste Vorabinformation lokal aufgezeichnet und der Versuch bis zum Ablauf von sieben Tagen serverseitig gesperrt. Kein E-Mail-Liveversand. Die endgültige SEPA-Bestätigung und der vollständige Ablauf im Browser waren nicht Teil dieses Tests.
- Die lokale Testsuite prüft zusätzlich kostenlose und spätere Kündigung, Wiederholung, Fremdzugriff, Monatsende, Schaltjahr und Sommerzeit. 111 Tests, TypeScript und ESLint bestanden. Keine Bestandsbetriebe belastet, kein Render-Deployment.

## Kartenpflicht pro Betrieb und separate Speicherzustimmung

- Migration 0095 im lokalen PostgreSQL-Stack angewendet. Der Inhaber änderte im Chromium-Browser die Kartenpflicht für den Betrieb. Ohne Kartenpflicht gelang die Buchung trotz hinterlegter Ausfallgebühr ohne Zahlungsmethode und ohne Autorisierung einer Kartenbelastung. Allgemeine Stornobedingungen waren sichtbar.
- Mit Kartenpflicht blieb die Buchung ohne Karte gesperrt. Eine Mastercard wurde im echten Stripe-Sandbox-Checkout ohne Zustimmung zur dauerhaften Wiederverwendung hinterlegt. Die Karte war für eine Buchung bei diesem Betrieb verfügbar, erschien nicht in der allgemeinen Liste der Zahlungsmethoden, und eine Wiederverwendung wurde serverseitig abgelehnt. Die Gebühr von 25 Euro bei Nichterscheinen wurde beim Termin separat bestätigt.
- Eine zweite Testkartenhinterlegung mit ausdrücklich gewählter Speicherzustimmung erschien als wiederverwendbare Karte im Konto. Die Buchung damit gelang. Stripe enthielt für beide Testkundenreferenzen null PaymentIntents. Testdaten wurden bereinigt.
- 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Nächster Termin im Privatkonto

- Lokales Chromium mit Mobil-Viewport und einem temporären Clerk-Privatkonto. Fünf synthetische Termine deckten zwei zukünftige bestätigte, einen zukünftigen stornierten sowie zwei vergangene Termine ab.
- Die Standardansicht zeigte den zeitlich nächsten bestätigten Termin zuerst. Weitere zukünftige Termine waren chronologisch sortiert. Alle vier Statusfilter funktionierten. Unter Storniert erschien kein Hinweis auf einen nächsten Termin.
- Der Bereich für Terminpakete war aus dem Privatkonto entfernt. Mitgliedschaften und Badges sind separat in MEMBERSHIP_BADGES_PLAN.md geplant.
- Der Testaccount und die zugehörigen lokalen Daten wurden bereinigt. 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Rotierendes Startseitenbanner

- Migration 0096 im separaten lokalen Docker-Stack angewendet. Ein temporärer Clerk-Plattform-Owner lud im Management Center zwei PNG-Testbilder hoch, änderte ihre Reihenfolge und speicherte unterschiedliche Anzeigedauern von drei und fünf Sekunden.
- Auf der öffentlichen Startseite in Chromium wurden beide Bilder in der gespeicherten Reihenfolge angezeigt. Automatischer Wechsel, Pause und manueller Wechsel funktionierten. Im mobilen Browser mit reduzierter Bewegung blieb das erste Bild stehen und konnte manuell gewechselt werden.
- Ein einzelnes Bannerbild wurde ohne Rotationssteuerung gezeigt. Nach Entfernen aller Bilder griff das Standardmotiv. Unveröffentlichte Bilder waren über die öffentliche Bild-URL nicht abrufbar. Die Testbilder und das temporäre Konto wurden bereinigt.
- 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Private Kunden-Badges

- Migration 0097 in der isolierten lokalen Datenbank angewendet. Im Chromium-Browser prüfte ein Betriebsinhaber die Auswirkungen bei fünf beziehungsweise vier abgeschlossenen Besuchen. Die Vorschau änderte keine Regel. Ein Kunde erfüllte die Regel mit vier Besuchen an zwei Filialen. Storno, Nichterscheinen, ein älterer Besuch, der Besuch eines anderen Betriebs sowie mehrere Leistungen pro Besuch änderten das Ergebnis nicht.
- Die Vorschau einer Verschärfung zeigte den Verlust eines Badges. Nach simulierter Alterung eines Besuchs verschwand das Stammkunden-Badge automatisch aus dem Privatkonto. Manuelles Vergeben und Entziehen eines VIP-Badges waren in der mobilen Kontoansicht sichtbar und wurden im Audit erfasst.
- Ein fremdes Kundenkonto sah keine Badges. Anonymer Zugriff auf die private Ansicht und VIP-Vergabe an einen fremden Betriebskunden wurden abgelehnt. Die Testkonten und lokalen Testdaten wurden bereinigt.
- 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Privates Kundenprofilfoto

- Migration 0098 im isolierten lokalen Stack angewendet. Chromium mit Mobil-Viewport und zwei temporären Clerk-Privatkonten prüfte Vorschau vor dem Speichern, Verwerfen, Ersetzen, Abbruch des Löschdialogs und bestätigtes Löschen. Gespeicherte Fotos blieben nach Neuladen sichtbar. Nach dem Löschen meldete die Foto-API HTTP 404.
- Das Displaybild wurde als quadratisches WebP mit 512 Pixeln bereitgestellt. Ein zu kleines Bild wurde serverseitig abgelehnt. Anonyme Anfragen wurden abgewiesen. Das zweite Konto konnte das Bild auch mit der Kunden-ID des ersten Kontos nicht abrufen. Der Bildendpunkt lieferte Cache-Control no-store und eine Same-Origin-Richtlinie.
- Beide Testkonten und ihre lokalen Testdaten wurden bereinigt. 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Öffentliche Kundenprofile und einzelne Freigaben

- Migration 0099 im isolierten lokalen Stack angewendet. Chromium mit zwei temporären Clerk-Privatkonten und einem anonymen Browser prüfte die privaten Voreinstellungen sowie die ausdrückliche Aktivierung mit eigenem Anzeigenamen und eigenem Profil-Link.
- Im Browser wurde zunächst ausschließlich VIP freigegeben. Danach wurden das Foto und Stammkund:in freigegeben und VIP widerrufen. Der öffentliche Endpunkt lieferte nur Anzeigename, Fotostatus und freigegebene Badge-Bezeichnungen mit Betrieb. Unveröffentlichte Bilder blieben über die öffentliche Foto-URL unerreichbar.
- Fotoersatz widerrief die bisherige Fotofreigabe. Ein älterer Freigabestand konnte das neue Foto nicht freigeben. Ein nicht mehr verdientes Badge verschwand aus dem öffentlichen Profil. Die vollständige Deaktivierung blieb anschließend möglich. Profil- und Foto-Endpunkt meldeten HTTP 404.
- Testkonten und lokale Testdaten wurden bereinigt. 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Club-Mitgliedschaften und Club-Badges

- Migration 0100 im isolierten lokalen Stack angewendet. In Chromium legte ein Betriebsinhaber einen Club mit Badge und einer 30-Tage-Laufzeit an und lud einen vorhandenen Betriebskunden ein. Eine wiederholte Einladung erzeugte keinen zweiten Eintrag. Anonyme Anfragen, Zugriff auf das Betriebsmodul durch ein Privatkonto und eine Einladung für ein fremdes Betriebskonto wurden abgelehnt.
- Im mobilen Kundenkonto war die Einladung vor der Annahme sichtbar. Das Badge erschien nach Annahme und die Laufzeit wurde gespeichert. Der Kunde gab das Badge separat für sein öffentliches Profil frei. Beim Austritt verschwand es aus beiden Ansichten. Nach erneuter Einladung und Annahme war das Badge wieder privat. Das Beenden der Mitgliedschaft durch den Betrieb wurde ebenfalls geprüft.
- Testkonten und zugehörige lokale Daten wurden bereinigt. 111 automatisierte Tests, TypeScript und ESLint bestanden. Kein Render-Deployment.

## Einmaliger Club-Pass und kostenlose Einladungen

- Migration 0101 angewendet. TypeScript, ESLint und 111 automatisierte Tests bestanden.
- Lokal in Chromium geprüft. Ein Privatkonto erhielt HTTP 403 für Betriebsangebote. Stripe-Sandbox-Onboarding öffnete sich über Bookity. Ein Händlerkonto ohne Karten- und Auszahlungsfreigabe erhielt HTTP 409 beim Versuch, einen bezahlten Pass einzuschalten. Der Inhaber schaltete ein für den Test per Datenbank vorbereitetes Angebot im Browser aus. Danach konnte er erfolgreich kostenlos einladen. Annahme, Badge, Austritt und erneute Einladung funktionierten.
- Die Sandbox-Kartenzahlung, Freischaltung nach Zahlung und Verarbeitung eines echten Connect-Webhooks bleiben offen. Stripe zeigte beim Händlerkonto offene Onboarding-Anforderungen und meldete, dass Kartenzahlungen und Auszahlungen deaktiviert sind. Es wurde keine Zahlung ausgelöst. Kein Render-Deployment.

## Kartenpflicht, Terminzahlungen und Startseitenbanner

- Chromium im isolierten lokalen Stack bei 1280 und 390 Pixeln. In der Terminübersicht war das gemeldete Backtick-n nicht sichtbar. Beim Abschalten erschien „Kartenpflicht entfernt“. Beide Gebührenfelder waren deaktiviert. Ein direkter API-Schreibversuch mit Ausfallgebühren erhielt HTTP 409.
- Eine Online-Buchung ohne Karte enthielt weder Zahlungsreferenz noch No-Show-Autorisierung. Beim Wiedereinschalten erschien „Kartenpflicht gespeichert“. Die Gebühr blieb auf null, bis neue Werte gespeichert wurden. Die zuvor gebuchte Gebührenregel blieb erhalten.
- Der Tageskalender zeigte bei einem abgeschlossenen Termin „Zahlung offen“. Eine im Dashboard erfasste Barzahlung änderte den Status zu „Zahlung erhalten“. Der Zahlungsverlauf im Kundenkonto bezeichnete den Eintrag auf Desktop und bei 390 Pixeln als „Zahlung“.
- Migration 0102 für das Hauptbild der Bannerrotation angewendet. Im Management Center Reihenfolge und Dauer gespeichert. Automatische Rotation auf Desktop sowie manuelle Navigation bei 1280, 360 und 390 Pixeln geprüft.
- Kein Render-Deployment und keine Live-Zahlung.

## Kundensperren und freigegebene Badge-Motive

- Migration 0103 im isolierten lokalen Stack angewendet. Chromium bei 1280 und 390 Pixeln mit zwei Testbetrieben und temporären Clerk-Konten geprüft.
- Für dieselbe Kundin zeigte der erste Betrieb acht Buchungen, einen Kundenstorno und einen No-Show. Ein Betriebsstorno blieb aus der Kundenstorno-Zahl. Der zweite Betrieb sah für dieselbe Kundin nur seine eine Buchung. Fremde Kundendaten lieferten HTTP 404. Der Zugriff auf den Statistikendpunkt des anderen Betriebs lieferte HTTP 403. Sperren und Entsperren mit Begründung funktionierten.
- Alle drei Motivauswahlen boten zehn Optionen. Im Browser wurden das Stammkundenmotiv Blatt, das VIP-Motiv Schild und das Clubmotiv Pokal ausgewählt. Der Club-Pokal erschien im Privatkonto unter dem Foto und nach der Freigabe am öffentlichen Profil sowie neben dem Kundennamen des zweiten Betriebs.
- Der zweite Betrieb sah ausschließlich das freigegebene Club-Badge mit ausstellendem Betrieb. Nach dem Widerruf verschwand es beim erneuten Laden. Stammkunden- und VIP-Badge blieben privat. Nach Austritt und erneutem Beitritt wurde das Club-Badge nicht automatisch erneut freigegeben.
- Kein Render-Deployment.

## Automatische Bookity-Abo-Rechnungen

- Migration 0104 lokal angewendet. Im Integrationstest lösten bestätigte Erstzahlungen, erfolgreiche Verlängerungen und ein erfolgreicher erneuter Einzug jeweils eine PDF-Testrechnung aus. Eine fehlgeschlagene Verlängerung erzeugte keinen Beleg. Gleichzeitig wiederholte, signierte Stripe-Testereignisse erzeugten keine doppelten Rechnungen. Stripe-Antworten waren im Test simuliert.
- Ein vorübergehender Versandfehler führte zu einem erneuten Versuch. Vier eindeutige Testrechnungen erschienen in der lokalen E-Mail-Aufzeichnung mit den archivierten PDFs als Anhang. Der Worker des laufenden lokalen Stacks verarbeitete eine erneut eingeplante Testrechnung automatisch. Die SHA-256-Prüfsummen von Anhang und Archivdatei stimmten überein.
- In Chromium bei 1280 und 390 Pixeln konnte das Abrechnungskonto die PDF unter Management Center → Betriebe und Abrechnung → Abo-Rechnungen herunterladen. Support und anonyme Besucher hatten keinen Zugriff. Die Testkonten und Belege wurden bereinigt.
- TypeScript, ESLint und 111 automatisierte Tests bestanden. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment. Die PDFs sind als Testrechnungen gekennzeichnet. Die bestehenden Abbuchungswege laufen im Stripe-Testmodus. Für Testrechnungen ist standardmäßig die lokale E-Mail-Aufzeichnung vorgesehen.

## Mobile Kundenbuchung, Terminkalender und Zahlungen

- Lokale Chromium-Abnahme mit Touch-Emulation bei 360 × 800 und 390 × 800 CSS-Pixeln. Ein Testbetrieb hatte lange Standort-, Leistungs- und Variantennamen. In beiden Ansichten wurde eine Leistung mit Zusatz, ein Datum und ein Zeitfenster ausgewählt und der Termin erfolgreich gebucht.
- Im Betriebsdashboard wurde der Terminkalender über die mobile Bereichsauswahl geöffnet. Tages-, Wochen- und Monatsansicht, Statusfilter und der Bestätigungsdialog für den Terminabschluss wurden geprüft. Der geöffnete Dialog blieb innerhalb des Viewports.
- In beiden Breiten ließ sich „Zahlungen“ direkt am Termin öffnen und eine Barzahlung erfassen. Der offene Status wurde aktualisiert und der Vorgang erschien in den Tagesumsätzen mit der mobilen Darstellung der Zahlungsarten. Pro Termin entstand genau ein Zahlungseintrag.
- Gemessene Dokumentbreite entsprach in der Buchung, Wochen- und Monatsansicht, geöffneten Zahlungserfassung und den Tagesumsätzen jeweils exakt dem Viewport. Buchungs- und Zahlungsschaltfläche waren mindestens 44 CSS-Pixel hoch.
- TypeScript, ESLint und 111 automatisierte Tests bestanden. Kein Render-Deployment.

## Mobile Terminübersicht, Kundensperren, Kundenliste und Bannereditor

- Lokale Chromium-Abnahme mit Touch-Emulation bei 360 und 390 CSS-Pixeln. Beim Ausgangstest mit langen Testinhalten war das Dokument bei einem 360-Pixel-Viewport in der Terminübersicht 758 Pixel breit, in der Kundenansicht 772 Pixel und im Bannereditor 1116 Pixel. Nach der Korrektur entsprach die gemessene Dokumentbreite in allen vier Ansichten jeweils exakt dem Viewport.
- Terminübersicht bei beiden Breiten mit langem Standort und langer Leistung geprüft. Statusfilter gewechselt, den Stornodialog geöffnet und abgebrochen. Der Termin wurde nicht storniert.
- Kundensperren bei beiden Breiten mit Auswahl eines Kunden, Buchungszahlen, langem Sperrgrund und Aufheben der Sperre geprüft. In Kundenliste und privater Kartei einen langen Kundennamen gesucht und das Profil geöffnet. Das freigegebene Badge mit langem Ausstellernamen blieb sichtbar.
- Im Bannereditor bei beiden Breiten ein Bild mit langem Dateinamen und langer Beschreibung hochgeladen und zur Rotation hinzugefügt. Anzeigedauer und Reihenfolge gespeichert und die veröffentlichte Rotation geprüft.
- TypeScript, ESLint und 111 automatisierte Tests bestanden. Temporäre Testdaten wurden bereinigt. Kein Render-Deployment.

## Lokaler Abschlusslauf für Buchungen, Zahlungen und Betriebsfunktionen

| Bereich | Ergebnis |
| --- | --- |
| Kundenbuchung und Kalender | In Chromium bei 360 und 390 Pixeln eine Leistung mit Zusatz gebucht. Datum, Uhrzeit, Tages-, Wochen- und Monatsansicht, Statusfilter und Terminabschluss geprüft. |
| Terminzahlungen | An beiden Breiten eine Barzahlung erfasst. Pro Termin entstand ein Zahlungseintrag. Zahlungsstatus und Tagesumsätze aktualisierten sich. |
| Bookity-Abo-Rechnungen | Erstabbuchung, Verlängerung, fehlgeschlagene Zahlung, erneuter Einzug, Webhook-Duplikat und Versandretry mit simulierten Stripe-Antworten geprüft. Der lokale Versandmitschnitt enthielt das archivierte PDF. Die Abrechnungsrolle konnte es auf Desktop und bei 390 Pixeln herunterladen. Anonyme Zugriffe und die Supportrolle erhielten keinen Zugriff. |
| Terminübersicht, Kundensperren und Kundenliste | Bei 360 und 390 Pixeln Statusfilter, Stornodialog, betriebsbezogene Buchungszahlen, Sperren und Entsperren, Kundensuche sowie private Kartei geprüft. |
| Badges und Clubs | Zehn Motive, kostenloser Club-Beitritt, Anzeige am Profilbild, Sichtbarkeit für den zweiten Betrieb, Widerruf und private Voreinstellungen geprüft. Im ersten Browserlauf fehlte die Einladung innerhalb der fünf Sekunden Wartezeit. Im separaten Wiederholungslauf lieferte die API die richtige Einladung und der vollständige Browserablauf bestand. |
| Banner | Bei 360 und 390 Pixeln Fotos hochgeladen, in die Rotation aufgenommen, Reihenfolge und Dauer gespeichert. Das Hauptbild blieb Teil der veröffentlichten Rotation. |

In den geprüften mobilen Ansichten entsprach die gemessene Dokumentbreite dem Viewport. Der eingefrorene pnpm-Lockfile, TypeScript, ESLint und 111 automatisierte Tests bestanden. In einer leeren temporären PostgreSQL-Datenbank liefen alle Migrationen bis 0104 durch. Die temporäre Datenbank und die Browser-Testdaten wurden bereinigt.

**Offen** bleiben der bezahlte Club-Pass mit einem für Karten und Auszahlungen freigegebenen Stripe-Connect-Sandbox-Händler samt echtem Connect-Webhook sowie die produktive Abo-Abrechnung und der echte Zustellnachweis der Rechnungs-E-Mail. Die gesonderte Clerk-AGB-Abnahme und die Wiederherstellung in der Render-Vorschau werden weiterhin in [TODO.md](TODO.md) geführt.

**Git-Freigabe** für einen Branch, den Render nicht automatisch bereitstellt. Solange die Vorschau bei Pushes auf main automatisch deployt, würde ein Push auf main gegen die Vorgabe dieses Abschlusslaufs verstoßen. Für den Push gehören die vier SQL-Migrationen 0101–0104, ihr Journal und der pnpm-Lockfile zu den Anwendungsänderungen. Die lokale .env bleibt ignoriert. In diesem Lauf gab es keinen Git-Push, kein Render-Deployment, keine Live-Abbuchung und keinen Live-Versand.

## Nachprüfung der offenen Abnahmepunkte

- Mit dem vorhandenen Stripe-Testschlüssel und neuen synthetischen Kunden in zwei isolierten lokalen PostgreSQL-Datenbanken geprüft. Die Stripe-Sandbox bestätigte eine Kartenverlängerung und lehnte eine zweite ab. Nur die bestätigte Zahlung verlängerte das Abo und erzeugte eine PDF-Testrechnung. Der Testversand erhielt dieselben PDF-Bytes wie das Archiv. Die synthetischen Stripe-Kunden wurden bereinigt.
- Den Testdatenbestand mit PostgreSQL 17 in eine separate lokale Datenbank zurückgespielt. Rechnungsstatus und SHA-256-Prüfsumme des archivierten PDFs stimmten überein. Beide temporären Datenbanken wurden entfernt. Dies ist eine lokale Probe mit synthetischen Daten.
- Neuer Club-Pass-Regressionstest mit echter lokaler API und PostgreSQL sowie simuliertem Stripe-Checkout. Signaturfehler, fremdes Connect-Konto und falscher Betrag führten zu keiner Freischaltung. Zwei parallele gültige Testereignisse aktivierten genau eine Mitgliedschaft und erzeugten einen Audit-Eintrag. 112 automatisierte Tests bestanden.
- Reale Abnahme ausstehend: Das verbundene Stripe-Testkonto zeigte beim Abgleich null deutsche Händler mit gleichzeitig freigegebenen Kartenzahlungen und Auszahlungen. Für den Resend-Empfangstest fehlt der lokal verfügbare API-Schlüssel sowie ein bestätigtes Testpostfach. Für die Clerk-Abnahme fehlen die freigegebenen URLs. Das Render-Dashboard forderte eine Anmeldung. Die produktive Abrechnung benötigt eine Entscheidung zu Rechnungsdaten, Steuerbehandlung, Abrechnungsformat und Live-Freigabe. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

## Render-Wiederherstellungsprobe · an den Betreiber übergeben

- Im Render-Dashboard war `beautyhub-preview-db` verfügbar (PostgreSQL 18.7, Frankfurt). Unter Recovery waren ein Wiederherstellungsfenster von drei Tagen und ein vorhandener logischer Export vom 27. Dezember 2026 um 10:24 UTC sichtbar.
- Die Konfiguration für eine neue, separate Wiederherstellungsinstanz zeigte 6,30 US-Dollar pro Monat mit sekundengenauer anteiliger Abrechnung. Die Instanz wurde nicht angelegt. Der Betreiber hat die manuelle Prüfung übernommen. Es wurde kein Export heruntergeladen und keine Wiederherstellung ausgeführt.
- Die Vorschau-Datenbank, ihre Einstellungen und die angeschlossene Anwendung wurden nicht verändert. Kein Render-Deployment. Die Wiederherstellungsabnahme bleibt offen, bis das Ergebnis der manuellen Probe vorliegt.

## Lokaler Nachlauf ohne Render

- ESLint und 21 automatisierte Tests in sechs Dateien bestanden. Geprüft wurden unter anderem der Stripe-Testmodus für Kundenkarten, der Abo-Abrechnungszeitplan und die Buchungsregeln. Der Lauf benötigte keine aktive Datenbank und bestätigte keine externen Zustellungen.
- Lokal war weder eine Resend-Konfiguration noch ein Connect-Webhook-Secret verfügbar. Der echte Club-Pass- und Rechnungsempfangstest bleiben offen. Die Clerk-Abnahme wartet auf freigegebene Rechtstexte. Die Render-Wiederherstellung ist zurückgestellt. Kein Render-Deployment.

## Kostenpflichtiger Club-Pass in der Render-Vorschau

- Lokaler Abschlusslauf mit temporärem PostgreSQL und Clerk-Development-Konfiguration. 121 Tests in neun Dateien bestanden. Die Club-Pass-Regression prüft Händleranlage und Onboarding-Link, Checkout mit korrektem Betrag und verbundenem Händler, Ablehnung fehlerhafter Ereignisse und genau eine Aktivierung bei paralleler Webhook-Zustellung. Stripe-Antworten und Webhook-Zustellung wurden in diesem Test simuliert.
- Neun Schutztests prüfen die ausdrückliche Vorschau-Freigabe, die übereinstimmenden HTTPS-Adressen, das separate Connect-Signaturgeheimnis und die Ablehnung von Live-Schlüsseln. ESLint bestanden.
- Eine schreibgeschützte Abfrage der Stripe-Sandbox ergab keinen deutschen Händler mit gleichzeitig freigegebenen Kartenzahlungen und Auszahlungen. Echtes Stripe-Onboarding im Browser, Kauf und Stripe-Webhook-Zustellung stehen aus. Keine Live-Zahlung, kein Push und kein Render-Deployment.

## Betriebsantrag, Buchung, Support, Statistik und Abo-Rechnungen

- Management Center: Beim bestätigten Einladungsschritt enthält dieselbe E-Mail den klickbaren Vollantragslink. Lokaler Mitschnitt und simulierter Resend-Aufruf: korrekte Zieladresse, HTML-Link, Versandstatus und nur ein Aufruf pro Vorgangs-ID. Die Vorschau erzeugt keinen verwendbaren Token. Kein Versand an echte Empfänger.
- 121 automatisierte Tests mit isoliertem PostgreSQL bestanden. Die Migrationen 0105 bis 0107 wurden lokal angewendet. Geprüft wurden unter anderem Buchung ohne Checkbox bei ausgeschalteten Gebühren, Kennzeichnung und Lesestatus von Supportantworten einschließlich Fremdzugriff sowie Abo-Rechnungslisten und bytegleiche PDF-Downloads durch den jeweiligen Betriebsinhaber.
- Acht Chromium-Browsertests bestanden, jeweils auf Desktop und emuliertem Mobilgerät. Geprüft wurden die Registrierungsschaltfläche aus dem Vollantragslink, sichtbare Fehler, simulierte Weiterleitung, getrennte Statistik-Einwilligung, Speicherung und Widerruf. Die Browserläufe verwendeten simulierte API-Antworten. Die öffentliche Bannerpause wirkt weiterhin nur in der eigenen Anzeige.
- Website-Statistik speichert aggregierte Seiten- und Buchungsereignisse pro Tag. Filter- und Ladezeitmessungen sind noch nicht enthalten. Die Datenschutzbeschreibung für einen veröffentlichten Einsatz muss um die Statistik ergänzt werden.
- Die Rechnungsliste verwendet das vorhandene Sandbox-Archiv. Die Rechnungsvorlage liegt in ABO_RECHNUNGSVORLAGE.md. ZUGFeRD-Erzeugung, Validierung und produktiver E-Rechnungsversand sind offen. Kein Render-Deployment.

## ZUGFeRD und Rechnungsversand im lokalen Testmodus

- Zwei getrennte Testsuiten auf temporärem PostgreSQL mit Migration 0108, einmal mit ZUGFeRD und einmal mit den bisherigen PDF-Testrechnungen. Je 121 Tests bestanden. TypeScript, ESLint und API-Build bestanden.
- Vier ZUGFeRD-Testrechnungen nach simulierten Stripe-Zahlungen archiviert. Das eingebettete factur-x.xml wurde extrahiert und gegen EN 16931 und die Factur-X-Regeln geprüft. Rechnungsbetrag 49,99 Euro, offener Betrag 0 Euro. Der Standardversand übersprang ZUGFeRD-Testrechnungen. Der lokale Mitschnitt erhielt nach Wiederholung bei simuliertem Fehler dieselben PDF-Bytes wie der betriebsgebundene Download und das Archiv.
- Die synthetische Musterrechnung bestand veraPDF 1.30.2 im Profil PDF/A-3b. Die Testrechnung simuliert 19 Prozent Umsatzsteuer und Bruttotarife. Die produktive Steuerkonfiguration wartet auf die bestätigten Angaben von Asart GmbH. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Lokale Asart-Konfigurationsvorlage

Der Offline-Prüfbefehl akzeptierte vollständige synthetische Angaben und beanstandete eine fehlende Steuerkennung, einen fehlenden Steuersatz sowie einen TEST-Nummernkreis. Die bewusst unvollständige lokale Asart-Datei meldete die noch offenen Felder. Git ignoriert die lokale Eingabedatei. Keine Verwendung bestätigter Asart-Daten im Rechnungslauf, kein Versand und kein Render-Deployment.

### Konfigurierter ZUGFeRD-Rechnungslauf

- 121 Tests auf isoliertem PostgreSQL bestanden. Vier simulierte Stripe-Zahlungen erzeugten ZUGFeRD-Testrechnungen aus config/zugferd.test.json. Aussteller, Anschrift, Rechnungskontakt und der synthetische Steuersatz von 7 % wurden im eingebetteten XML geprüft. EN 16931 und Factur-X-Validierung ohne übersprungene Regeln, Gesamtsumme 49,99 Euro, offener Betrag 0 Euro.
- Archiv, authentifizierter HTTP-Download und PDF im lokalen Mail-Mitschnitt waren bytegleich. Fremdzugriff blieb gesperrt. Der Standardversand übersprang die ZUGFeRD-Testrechnungen. Der simulierte Versandfehler wurde nach Wartezeit erfolgreich wiederholt.
- TypeScript, ESLint und API-Build bestanden. Der Prüf-Befehl für die getrennte Asart-Datei ist im Serverbundle nicht enthalten. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Downloadvergleich für Betriebsinhaber und Management Center in Chromium

- Die synthetische ZUGFeRD-Rechnung TEST-0000001 wurde über die vorhandenen Download-Komponenten des Betriebsdashboards und des Management Centers geladen. Beide Ansichten wurden in Chromium auf Desktop und in der Pixel-7-Emulation geprüft. Der lokale Test nutzte die echten API-Routen, isoliertes PostgreSQL und simulierte Clerk-Identitäten für den Betriebsinhaber und die Abrechnungsrolle. Ein echter Clerk-Login war nicht Gegenstand dieses Laufs.
- Alle vier Downloads hießen Bookity-TEST-0000001.pdf und stimmten bytegenau mit dem Archiv überein. SHA-256: 295009422c53d59aa15a9662a7c93a3471fa24827760921f774c8d15f07c3a75.
- 68 API-Integrationstests bestanden. Der Browser-Testaufbau und die temporäre Datenbank wurden entfernt. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Downloadvergleich mit echten Clerk-Development-Sitzungen

- Gespeicherte synthetische ZUGFeRD-Musterrechnung in ein separates lokales PostgreSQL-Archiv übernommen. Den bestätigten Testkonten wurden Betriebsinhaber und Plattform-Owner ausschließlich in dieser Testdatenbank zugeordnet. Bookity war an 127.0.0.1 gebunden, der Mailversand war deaktiviert.
- Mit kurzlebigen Clerk-Development-Einmaltickets zwei echte Sitzungen in separaten Chromium-Kontexten erstellt. Im Betriebsdashboard unter Organisation → Abo-Rechnungen und im Management Center unter Betriebe und Abrechnung jeweils Bookity-TEST-0000001.pdf über die vorhandenen Schaltflächen heruntergeladen.
- Beide Downloads stimmten bytegenau mit der gespeicherten Musterrechnung überein. SHA-256: b16865a02240842c69cbec16faa111316089e75ebc70ebe466d8b9b5394f6ebb. Beide Rechnungs-API-Einstiege lieferten ohne Sitzung HTTP 401.
- Die Testkonten wurden im Browser abgemeldet, der temporäre Server und die isolierte Testdatenbank beendet. Kein Live-Versand, keine Abbuchung und kein Render-Deployment.

### Echte Stripe-Sandbox-Verlängerung bis ZUGFeRD-Download und Mail-Mitschnitt

- Einen neuen synthetischen Stripe-Sandbox-Kunden mit Visa-Testkarte verwendet. Ein bereits genehmigter, fälliger Starter-Testvertrag mit Verlängerungszustimmung wurde ausschließlich in separatem lokalen PostgreSQL vorbereitet. Zwei parallele Aufrufe des echten Verlängerungsjobs führten zu genau einem bezahlten Zahlungsvorgang über 49,99 Euro. Stripe bestätigte succeeded und livemode=false. Die lokale Laufzeit wurde verlängert. Ein erneut gestarteter Job erzeugte keine weitere Zahlung.
- Der Job archivierte genau eine ZUGFeRD-Rechnung. Das eingebettete factur-x.xml bestand die EN-16931- und Factur-X-Regeln ohne übersprungene Validierung. Gesamtbetrag 49,99 Euro, offener Betrag 0 Euro. Der lokale Versandmitschnitt enthielt genau einen PDF-Anhang, und der Rechnungsversandstatus wechselte auf sent.
- Mit einer echten Clerk-Development-Sitzung des bestätigten Betriebsinhaber-Testkontos in Chromium unter Meine Betriebe → Organisation → Abo-Rechnungen heruntergeladen. Archiv, PDF im Mail-Mitschnitt und Bookity-TEST-0000001.pdf aus dem Browser waren bytegleich. SHA-256: 223b9e041e3f1302ed2b6cacb458aa535345abc2b2ce5c9e87a8013ab3c9b21b.
- Die Abrechnung verarbeitete die unmittelbare Stripe-API-Antwort. Die Webhook-Zustellung war nicht Teil dieses Laufs. Isolierte Datenbank, lokaler Mitschnitt und synthetischer Stripe-Kunde wurden bereinigt. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Echte Stripe-Webhook-Zustellung und Wiederholung der Abo-Verlängerung

- In separatem lokalem PostgreSQL einen fälligen synthetischen Starter-Vertrag über 49,99 Euro verwendet. Die echte Stripe-Sandbox bestätigte genau eine Verlängerungszahlung. Die Stripe CLI lieferte das dazugehörige Sandbox-Ereignis payment_intent.succeeded an die lokale App. Der Webhook antwortete mit HTTP 204. Die Ereignis-ID wurde zusätzlich über die Stripe-Sandbox-API bestätigt.
- Nach dem Versand in den lokalen Mitschnitt exakt denselben Request-Body und denselben Stripe-Signaturheader innerhalb des Signaturzeitfensters erneut an den lokalen Endpunkt gesendet. Wieder HTTP 204. Danach weiterhin eine archivierte ZUGFeRD-Rechnung, ein Aufruf des lokalen Versanddienstes, ein Mitschnitt, ein Versandversuch und keine weitere Verlängerung des bereits aktualisierten Abos.
- Zwei Vorläufe mit einem fehlerhaften Aufzeichnungsaufbau erhielten HTTP 400. Im erfolgreichen Lauf leitete ein separater Loopback-Proxy die Originalbytes unverändert weiter. Der Anwendungscode wurde für den Test nicht geändert. Synthetische Stripe-Kunden und lokale Testdaten wurden bereinigt. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Konfigurierter Aussteller und dauerhafter Rechnungsnummernkreis

- Migration 0109 lokal in zwei isolierten PostgreSQL-Datenbanken geprüft. Je 121 Tests mit ZUGFeRD-Testrechnungen beziehungsweise bisherigen PDF-Rechnungen bestanden. TypeScript, ESLint und API-Build bestanden.
- Aussteller, Anschrift, Steuerkennung, Registerangaben und Rechnungskontakt werden aus der Konfiguration bezogen. Vier synthetische ZUGFeRD-Rechnungen erhielten TEST-ZF-0004101 bis TEST-ZF-0004104. Ein während des Tests auf 1 abgesenkter Startwert setzte den bestehenden Nummernkreis nicht zurück. XML, Rechnungsliste, Download und Mailanhang verwendeten dieselbe dauerhaft gespeicherte Nummer. Die bisherigen PDF-Rechnungen behielten ihre Nummern.
- Der Testpfad verwendete die separate Sandbox-Datei und lokale Mitschnitte. Der unterstützte Abrechnungsfall ist ein inländischer Bruttopreis mit konfiguriertem positivem Steuersatz. Die bestätigte Asart-Datei ist noch nicht mit dem laufenden System verbunden. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Konfigurierter Nummernkreis mit zwei echten Stripe-Sandbox-Verlängerungen

- Ein Starter-Testabo in separatem lokalen PostgreSQL mit einem synthetischen Stripe-Sandbox-Kunden und Visa-Testkarte verwendet. Für die zweite Fälligkeit wurde ausschließlich die Uhr des lokalen Verlängerungsjobs vorgestellt. Stripe bestätigte zwei unterschiedliche erfolgreiche PaymentIntents über je 49,99 Euro im Testmodus. Parallele Aufrufe erzeugten je Fälligkeit genau eine Zahlung.
- Der Nummernkreis vergab TEST-ZF-0004101 und TEST-ZF-0004102. Pro Rechnung stimmten die gespeicherte Nummer, die Dokument-ID in factur-x.xml, die sichtbare Nummer im Betriebsdashboard sowie die Dateinamen von Download und Mailanhang überein. Beide XML-Dateien bestanden EN 16931 und Factur-X. Mit echter Clerk-Development-Sitzung des Betriebsinhabers in Chromium geprüft.
- Archiv, Browserdownload und PDF im lokalen Mail-Mitschnitt waren je Rechnung bytegleich. SHA-256 für 4101: 3cbedc2a3674bfdeaca0189598991bce9eec7a130de8856fb8bd07fdd5b54b74. SHA-256 für 4102: 7c1af1d6516e7e4dc9f2663eb906224fcd9ab4a48abdb23bf74057f23048bee4.
- Im ersten Lauf scheiterte die Browserprüfung an einer doppelten Textübereinstimmung im Testselektor. Mit einer Prüfung des sichtbaren Rechnungsnummernfelds bestand die vollständige Wiederholung. Testdatenbank, Sandbox-Kunden und Mitschnitte beider Läufe wurden bereinigt. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Parallel fällige Stripe-Sandbox-Verlängerungen zweier Testbetriebe

- Zwei synthetische Starter-Abos mit exakt derselben Fälligkeit, getrennten Stripe-Kunden und Visa-Testkarten in einer isolierten lokalen PostgreSQL-Datenbank angelegt. Beide Verlängerungsjobs parallel gestartet. Stripe bestätigte zwei unterschiedliche Zahlungen über je 49,99 Euro im Testmodus. Jede Zahlung war dem zugehörigen Betrieb zugeordnet.
- Der gemeinsame Testnummernkreis vergab TEST-ZF-0004101 an Betrieb B und TEST-ZF-0004102 an Betrieb A. Beide XML-Dateien bestanden EN 16931 und Factur-X. Pro Betrieb stimmten XML-Rechnungsnummer, archivierte Nummer und PDF-Dateiname im lokalen Mail-Mitschnitt überein. Je Betrieb genau eine Rechnung und ein Mitschnitt. Ein weiterer Job fand keine fällige Verlängerung.
- Die Testkunden, die isolierte Datenbank und die lokalen Mail-Mitschnitte wurden bereinigt. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### Rechnungsnummer nach abgelehnter Verlängerung und erfolgreichem Stripe-Wiederholungseinzug

- In isoliertem lokalem PostgreSQL den Testnummernkreis mit zuletzt vergebener Nummer 4101 vorbereitet. Stripe lehnte die Verlängerung eines synthetischen Betriebs mit einer Ablehnungs-Testkarte ab. Der Zahlungsversuch blieb bei 0 Euro, die Abo-Laufzeit änderte sich nicht. Der Zähler blieb bei 4101, es gab weder eine Rechnung noch einen lokalen Mail-Mitschnitt.
- Die Ersatzkarte wurde im echten Stripe-Sandbox-Checkout mit Test-Mastercard hinterlegt. Der Wiederholungseinzug ging über 49,99 Euro ein und verlängerte das Abo genau einmal. Der ursprüngliche PaymentIntent wurde storniert.
- Genau eine ZUGFeRD-Rechnung erhielt die nächste freie Nummer TEST-ZF-0004102. Das eingebettete XML bestand EN 16931 und Factur-X. Der lokale Mail-Mitschnitt enthielt einen bytegleichen archivierten Anhang mit derselben Nummer. Wiederholte Job- und Abschlussaufrufe erzeugten keine weitere Zahlung.
- Der Stripe-Testkunde, lokale Mitschnitt und temporäre Datenbank wurden bereinigt. Kein Live-Versand, keine echte Abbuchung und kein Render-Deployment.

### PDF-Anhang bei externen Forderungen

- Migration 0110 in isoliertem PostgreSQL geprüft. 121 automatisierte Tests bestanden. Unter anderem geprüft: gültiges PDF mit Unicode-Rechnungsreferenz, ungültige Datei, doppelte Referenz, Abrechnungsrolle, fehlende Anmeldung, Fremdbetrieb, Status nach Zahlung und bestehende Zahlungsampel. Erfassung ohne PDF bleibt für die Zahlungsampel möglich und erscheint nicht als Download in der Rechnungsliste.
- In lokalem Chromium mit echten Clerk-Development-Sitzungen im Management Center eine synthetische PDF-Datei hochgeladen und im Betriebsdashboard unter Organisation → Abo-Rechnungen heruntergeladen. Die PDF-Bytes waren identisch. Lokale Testdatenbank bereinigt, Mailversand deaktiviert und kein Render-Deployment.

### Firmenprüfung aus dem Vollantrag

Migration 0111 und Tests mit synthetischen Daten in einem separaten lokalen PostgreSQL-17-Container. 121 Tests in neun Dateien bestanden. Typecheck, ESLint und `git diff --check` bestanden. Der Integrationstest bestätigte die gleichzeitige erste Prüfung bei ungesetztem Schlüssel, die Ablehnung eines abweichenden konfigurierten Schlüssels, die manuelle Prüfung bei fehlender Historie, die automatische Erkennung belegter alter Trials und Demo-Freigaben sowie den Schutz vor doppelter Vergabe. Die vorausgefüllte Oberfläche wurde typgeprüft. Ein separater Browserlauf fand nicht statt. Keine Render-Änderung.

### Zweisprachige E-Mails für Termine und Betriebsanträge

121 lokale Tests mit isoliertem PostgreSQL, Typecheck, ESLint und `git diff --check` bestanden. PostgreSQL-Integrationstests prüften deutsche und englische Antragseingänge mit gültigem Statuslink, Einladungslinks, die Freigabe mit Dashboard-Zugang bei offener Zahlung, Buchungsbestätigung, Stornierung und Kalenderdatei. Ein abgefangener Resend-Request bestätigte die Zustellung einer englischen Erinnerung zum Fälligkeitszeitpunkt. Tests bestätigten außerdem die Neuplanung nach Umbuchung und die Unterdrückung nach Abwahl oder Storno. Resend-Aufrufe wurden simuliert. Kein Live-Versand, kein Render-Deployment.
