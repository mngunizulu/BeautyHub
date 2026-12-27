# Project state

## Management Center · Support-Warteschlange lokal abgenommen

- Der Bereich **Support** zeigt unzugewiesene, eigene, zugewiesene und erledigte Fälle. Jeder Fall hat höchstens eine zuständige Person. Übernahme und Übergabe werden protokolliert. Antworten werden serverseitig an Zuständigkeit und Fallversion gebunden. Die Kundenansicht zeigt die Supportantworten.
- Vier getrennte Clerk-Development-Supportkonten bestätigten die parallele Übernahme, Übergabe, Vertretung und Dublettenvermeidung. Migration 0076 und 96 automatisierte Tests sind lokal grün. Kein Live-Versand und kein Render-Deployment. [Testbericht](TEST_REPORT.md)

## Management Center · Demo, Betriebsfilter und CSV lokal geprüft

- **Betriebe und Abrechnung** bietet Tarif-, Demo- und Erstzahlungsfilter mit Sortierung und CSV-Export. Der Plattform-Owner und die Betriebsbetreuung können berechtigte Betriebe für 14 Tage für zusätzliche Tarif-Funktionen freischalten. Der CSV-Export ist dem Owner und der Abrechnung vorbehalten. Die Demo wird getrennt vom Vertrag geführt und endet automatisch.
- E-Mail-Vorschau, lokale Aufzeichnung, Browserdemo und Download sind abgenommen. 95 automatisierte Tests mit Migration 0075 bestanden. Der Status späterer Rechnungen und die Überfälligkeitsampel warten auf belastbare Fälligkeiten. [Testbericht](TEST_REPORT.md)
- Kein Live-Versand und kein Render-Deployment.

## Management Center · Internes Fundament lokal geprüft

- Der interne Einstieg unter `/ops` nutzt eine eigene Oberfläche und serverseitig getrennte interne Konten. Der Plattform-Owner vergibt die Rollen Betriebsbetreuung, Abrechnung und Support. Freischaltung, Rechteänderung und Deaktivierung sind im Auditverlauf nachvollziehbar.
- Migration 0073, der isolierte Clerk-Browserlauf und 93 automatisierte Tests bestanden. Das lokale Owner-Bootstrap verlangt eine neue, separate und verifizierte Clerk-Development-Identität. Die bestehende Clerk-Anwendung dient weiterhin als Identitätsanbieter. Die interne Domain, Einladungs-E-Mails und die rollenbezogenen Fachmodule folgen. [Lokale Einrichtung](MANAGEMENT_CENTER.md)
- Kein Git-Push und kein Render-Deployment.

## Phase 7 · Firmenprüfung und Trial-Schutz

- Der Admin erfasst einen verifizierten Registereintrag oder bei Einzelunternehmen und GbR die vollständigen bürgerlichen Namen mit der geprüften Anschrift aus dem Vollantrag. Für GbR werden die Namen aller Gesellschafter:innen erfasst. Der neue Nachweis speichert eine HMAC-basierte Firmenreferenz und die prüfende Admin-ID, keine zusätzliche Klartextkopie der Nachweise.
- Die Einmal-Trial-Regel greift im kostenlosen Freigabepfad bei aktivem `BEAUTYHUB_ENFORCE_COMPANY_TRIALS=1`. Ein vorhandener oder bestätigter historischer Anspruch zählt weiter. Der bezahlte Stripe-Pfad und die Standortverwaltung verwenden ihre bestehenden Regeln. Es gibt keinen automatischen historischen Datenabgleich.
- Durchsetzung ist standardmäßig deaktiviert. Für lokale Prüfungen einen stabilen, zufälligen 32-Byte-Schlüssel als 64 Hexzeichen in `BEAUTYHUB_COMPANY_TRIAL_HMAC_KEY` hinterlegen. Der Schlüssel bleibt privat und ist für die Wiedererkennung stabil zu halten. Geänderte Namens- oder Adressdaten und widersprüchliche Nachweise brauchen vor einem neuen Trial eine manuelle Zuordnung.
- Migration 0072, 92 automatisierte Tests, Browserprüfung als Plattformadmin und Wiederherstellung in eine zweite lokale Datenbank bestanden. AGB-Registrierungstest, Abgleich und Aktivierung für Bestandsdaten sowie Render-Restore stehen in der [Aufgabenliste](TODO.md).

## Phase 7 · Firmen-Trial-Vorschau lokal geprüft

- Unter **Betriebe verwalten → Trial-Vorschau öffnen** sehen Plattformadmins die Trial-Historie und Standortzahl je Betrieb. Ungeprüfte Firmenidentität und fehlende Trial-Historie sind als manuelle Prüffälle sichtbar. Bei Einzelunternehmen und GbR sind vollständiger bürgerlicher Name und Anschrift Prüfkriterien. Ein verifizierter Firmennachweis wird in diesem Schritt noch nicht gespeichert.
- Lokaler Admin-Browserlauf und 91 automatisierte Tests bestanden. Bestehende Daten und Freischaltungen bleiben erhalten. Die spätere Trial-Vergabe und ein möglicher historischer Abgleich sind eigene Schritte. [Testbericht](TEST_REPORT.md)

## Phase 7 · Cookie-Auswahl lokal abgenommen

- BeautyHub speichert die Zustimmung oder Ablehnung pro Browser. Über die Cookie-Einstellungen im Footer kann die Wahl in DE und EN geändert werden. Google Fonts wird erst nach Zustimmung geladen. Bei Widerruf entfernt BeautyHub das Stylesheet und verwendet wieder Systemschrift-Fallbacks.
- Desktop- und Mobile-Chromium bestätigten Ablehnung, Persistenz, spätere Zustimmung und Widerruf. 18 Browserfälle, Produktionsbuild, Frontend-Typecheck und gezieltes ESLint bestanden. [Testbericht](TEST_REPORT.md)
- Die AGB-Abnahme der Privatregistrierung und die Render-Wiederherstellung bleiben offen. [Offene Punkte](TODO.md)

## Phase 7 · Mastercard-Webhook bestätigt

- Stripe lieferte `checkout.session.completed` und `payment_intent.succeeded` im lokalen Mastercard-Sandbox-Lauf. BeautyHub beantwortete beide mit HTTP 204. Zwei gleichzeitige Wiederholungen des signierten Zahlungsereignisses änderten den Zahlungsabschluss nicht. Genau ein PaymentIntent, eine Mastercard-Testbelastung über 39,99 € und ein lokaler `stripe_test_paid`-Audit-Eintrag wurden überprüft. [Testbericht](TEST_REPORT.md)
- Die Privatregistrierung wartet weiter auf die freigegebene AGB-URL. Die Render-Wiederherstellung bleibt separat offen. [Offene Punkte](TODO.md)

## Phase 7 · Mastercard-Sandbox am 18. Dezember 2026

- Der lokale Browserlauf mit gehostetem Stripe Checkout und Mastercard-Testkarte hat die Hinterlegung der Zahlungsmethode, die Erstzahlung nach Admin-Freigabe und die Freischaltung einer kostenpflichtigen Funktion bestätigt. Der Betrieb blieb unveröffentlicht. Setup-Sitzungen schalten Managed Payments jetzt pro Anfrage aus. Alle 90 automatisierten Tests sind grün. Eine separate erfolgreiche Webhook-Zustellung wurde im Browserlauf nicht nachgewiesen.
- Die Privatregistrierung in DE/EN wartet auf die freigegebene AGB-URL. Die offene URL und der erneute Browsertest stehen in [TODO.md](TODO.md). Der Render-Restore bleibt ein separater Nachweis. Kein Render-Deployment.

## Phase 7 · Nachprüfung von Registrierung und Mastercard am 18. Dezember 2026

- Neue Privatkonten erreichen in DE und EN nach erfolgreicher Clerk-E-Mail-Verifizierung `/konto`. Der API-Zugriff ist in der aktuellen Clerk-Development-Konfiguration durch `LEGAL_ACCEPTANCE_REQUIRED` blockiert, weil das Registrierungsformular keine AGB-Zustimmung erfasst.
- Die Geschäftsregistrierung bestand mit echter Clerk-Development-Einladung bis zum eingereichten Vollantrag. Die lokale Stripe-Testkonfiguration fehlt. Die Zahlungsseite meldet dies und der Server blockiert die Admin-Freigabe ohne hinterlegte Testzahlungsmethode.
- Die API-Integration mit simulierter Stripe-Schnittstelle ist grün (51 Tests). Der gehostete Mastercard-Test und die vollständige Privatkonto-Abnahme bleiben offen. Der Render-Restore bleibt ein separater Nachweis. [Testergebnisse](TEST_REPORT.md)

## Phase 7 · Lokaler Abschlusslauf am 18. Dezember 2026

- Der lokale Abschlusslauf ist durchgeführt. Frischer Docker-Build mit Migration 0071 und Datenbank-Healthcheck, 90 automatisierte Tests, Lint, Typecheck, 14 öffentliche und vier angemeldete Chromium-Fälle sowie die gezielten Tablet-, Standort- und Betriebsantragsprüfungen sind grün.
- Die vollständige Abnahme nach Originalplan bleibt offen. Es fehlen insbesondere versionierte Registrierungs-AGB, die änderbare Cookie-Einwilligung und firmenbezogene Trial-Dubletten. Der optionale IP-Fallback fehlt. Der Ende-zu-Ende-Nachweis für Mastercard im gehosteten Stripe-Testcheckout sowie einzelne Registrierungsprüfungen stehen aus. Einzelheiten stehen im [Testbericht](TEST_REPORT.md).
- Der Render-Restore bleibt ein separater offener Nachweis. Die Wiederherstellung auf lokalem PostgreSQL ist bereits dokumentiert. Es gab kein Render-Deployment und keine Änderungen an Bestandskonten.

## Phase 7 · Gleichzeitige Buchungen

- Zwei gleichzeitige Buchungsanfragen aus getrennten angemeldeten Browser-Sitzungen für dieselbe Fachkraft und Startzeit führten zu genau einer Buchung. Die zweite Sitzung erhielt einen Konflikthinweis und zeigte nach automatischer Aktualisierung nur die verbleibenden freien Zeiten. Lokal mit der aktuellen API geprüft.

## Phase 7 · Karten-Nachladen

- Die mobile Services-Liste lädt Leaflet erst beim Öffnen der Karte. Desktop-Karte und Auswahl zwischen Karte und Liste wurden lokal geprüft. Das eigene JavaScript der Services-Liste sank im Produktionsbuild von 48,0 auf 4,1 kB gzip. Kein Render-Deployment.

## Phase 7 · Aktualität der Terminsuche

- Zwei getrennte angemeldete Sitzungen haben bei erneuter Suche bestätigt, dass freie und überlappende Startzeiten nach Buchung, Umbuchung und Storno trotz Zeitraster-Cache korrekt angezeigt werden. Die Prüfung lief mit der aktuellen API im selben lokalen Prozess.

## Phase 7 · Endgültige Versandfehler und Zeitraster

- Der lokale Retry-Test bestätigt den Status `failed` nach fünf Fehlern und prüft das Ausbleiben weiterer Zustellversuche. Für endgültige Fehler wird kein neuer Zeitpunkt berechnet.
- Die Terminsuche verwendet einen begrenzten, zeitzonenbezogenen Cache für wiederholt benötigte Zeitraster. Die Sommerzeit- und Datenbankregression ist grün. Kein Render-Deployment.

## Phase 7 · E-Mail-Wiederholung und Werbe-Abmeldung

- Lokal bestätigt sind die Wiederholung nach einem vorübergehenden Versandfehler, die einmalige Zustellung bei konkurrierenden Workern und die Unterdrückung späterer Kampagnenaufzeichnungen und bereits vorgemerkter Werbe-Folge-E-Mails nach Widerruf. Die Abmeldung im Kundenprofil blieb nach dem Neuladen gespeichert. Kein Live-Versand und kein Render-Deployment.

## Phase 7 · Erinnerungsversand

- Die lokale Browserabnahme bestätigte die Neuplanung der Erinnerung 24 Stunden vor dem umgebuchten Termin und die Entfernung aus der Versandwarteschlange nach Storno. Die Storno-E-Mail wurde im lokalen Capture weiter verarbeitet. Kein Render-Deployment.

## Phase 7 · Umbuchungs-E-Mails und Profileinstellungen

- Deutsche und englische Umbuchungs-E-Mails inklusive aktualisiertem Kalenderanhang sind lokal abgenommen. Die Profiloptionen für Sprache, Buchungs-E-Mails und optionale Erinnerungen wurden im Browser gespeichert und nach erneutem Laden geprüft. Bei deaktivierten Buchungs-E-Mails blieb die dritte Umbuchung ohne Benachrichtigung. Kein externer Versand und kein Render-Deployment.

## Phase 7 · Paket-Checkout und Kommunikation — 2026-12-18

- Paketkauf mit getrennten Geschäfts- und Privatkonten, Gutscheinrestguthaben, einmalige Rückbuchung nach wiederholtem Storno sowie Bestätigungs- und Storno-E-Mail sind lokal Ende zu Ende abgenommen. Der Checkout-Test ist im Repository wiederverwendbar. Die Testdatenbank und der E-Mail-Capture blieben lokal. Die Wiederherstellungsprobe auf Render steht weiterhin aus.

## Phase 7 · Frontend-Performance — 2026-12-18

- Clerk-Sprachpakete werden einzeln bei Bedarf geladen. Das statische JavaScript für den Einstieg sank im Produktionsvergleich um rund 18,2 Prozent gzip. Die Anmeldeoberfläche und der Sprachwechsel sind auf Desktop und Mobilgeräten geprüft. Die Render-Vorschau wurde nicht geändert.

## Phase 7 · Upgrade- und Startprobe — 2026-12-18

- Der aktuelle Docker-Compose-Stand startet lokal mit frischem PostgreSQL und Migration 0071. Die Homepage liefert HTTP 200, die API meldet eine verbundene Datenbank.
- Eine Sicherung auf Stand 0069 wurde getrennt wiederhergestellt und zweimal bis 0071 migriert. Die geprüften Bestandszeilen waren identisch. Individuelle Rechte und Einnahmeeinträge wurden nicht automatisch angelegt.
- Die angemeldeten Browserabläufe für Buchung, Galerie und Favoriten, Betriebsantrag und Leistungsgruppen sind jetzt auch in Mobile-Chromium abgenommen.
- Eine Wiederherstellungsprobe unter den Bedingungen des Zielhostings steht separat aus. Kein Render-Deployment.

## Phase 6 · Operative Filialrechte und getrennte Erlöse — 2026-12-18

- Inhaber können Kontakte, bestehende Leistungen, Terminstatus und normale Terminzahlungen für einzelne aktive Mitarbeitende und Filialen freigeben. Die API prüft bei jedem Zugriff Mitgliedschaft, Betrieb und Filiale. Bestehende Inhaber-/Leitungsrechte und CRM-Lesefreigaben werden weiterhin angewendet. Aktivierte Professional- und Enterprise-Betriebe sowie Betriebe mit einschlägigem Bestandsschutz können neue operative Freigaben vergeben. Die bisherigen Tarifregeln für personenbezogene Berichts- und Exportfreigaben gelten weiter.
- Die Rechte sind getrennt. Delegierte Kontaktpflege umfasst Name und Kontaktdaten. Notizen, Anhänge und Standortwechsel bleiben im bisherigen CRM. Delegierte Leistungsbearbeitung lässt Personalzuordnungen bestehen. Terminkorrekturen mit bereits erfasster No-Show-Einnahme, Gutscheine, Rabatte und Erstattungen werden nicht über eine delegierte Terminzahlungsfreigabe geöffnet.
- Im Kalender und Gutscheinbereich können Inhaber und Leitungen bereits erhaltene Gutschein- und No-Show-Zahlungen mit Betrag und tatsächlichem Zahlungsweg erfassen. Der Standortbericht und CSV führen diese Eingänge nach Erfassungsdatum getrennt von Termin-/Warenzahlungen, Gutscheineinlösung, Rückbuchungen und Gebührenprognosen. Je Gutschein oder Termin ist ein eindeutiger Zahlungseingang möglich. Wiederholungen mit identischen Daten sind idempotent.
- Migration `0071_ancillary_receipts.sql` legt eine leere Tabelle an. Historische Buchungen, Gutscheine, Rollen und Zahlungsstände werden nicht verändert. Historische Erlöse werden nur durch eine nachgewiesene manuelle Erfassung berücksichtigt. Die Eingabe löst keine Abbuchung aus. Ein App-Rollback lässt das additive Register bestehen.
- Separat spezifikationspflichtige Erweiterungen wie Arbeitszeiterfassung und neue Marketingmodule bleiben außerhalb dieses Abschlusses. Kein Render-Deployment.

## Phase 6 · Delegierte Berichte und Auditverlauf — 2026-12-17

- Inhaber verwalten je aktivem Mitarbeiterkonto und Filiale die Freigaben für Berichtseinsicht und CSV-Export. Ein Export erfordert Einsicht und Exportfreigabe sowie den bestehenden Exporttarif. Neue Freigaben brauchen Professional oder Enterprise. Der Entzug bleibt auch nach einem Tarifwechsel verfügbar. Rollenwechsel und Deaktivierung entfernen die individuellen Freigaben.
- Inhaber sehen die Audit-Ereignisse des eigenen Betriebs seitenweise im Team-Bereich. Änderungen an Freigaben erzeugen zusammen mit der Änderung ein Ereignis mit Akteur, Zeitpunkt und Ziel. Wiederholte Anfragen mit demselben Zustand erzeugen keinen doppelten Eintrag.
- Migration `0070_staff_permissions.sql` legt eine leere Tabelle an. Es gibt keinen Backfill und keine Änderung bestehender Inhaber-, Leitungs- oder CRM-Zugriffe. Der App-Rollback kann die frühere Version wieder starten und die additive Tabelle bestehen lassen.
- Phase 6 bleibt für delegierte Bearbeitung von Kundenprofilen und Leistungen, delegierte Termin- und Zahlungsaktionen sowie eine separate Erfassung der tatsächlich vereinnahmten Gutschein- und No-Show-Erlöse offen.

## Phase 6 · Finanzkennzahlen und Phase 7 · Abnahme — 2026-12-17

- Standortbericht und CSV weisen geschätzte No-Show-Gebühren für Termine im Berichtszeitraum aus, die aktuell als No-Show geführt werden. Je Termin zählt die jüngste No-Show-Schätzung. Nach einer Korrektur entfällt sie. Die Schätzung fließt nicht in Zahlungseingänge ein.
- Gutscheineinlösung und Guthabenrückbuchung bleiben getrennte Kennzahlen. Für echte Erlöse aus Gutscheinverkauf und No-Show-Gebühren fehlen eindeutige Zahlungsvorgänge mit diesem Zweck. Bis zur Ergänzung dieser Vorgänge lässt sich dafür kein belastbarer Erlös ausweisen.
- Phase 6 bleibt für einzeln delegierbare Schreib- und Berichtsrechte sowie den erweiterten Self-Service-Auditverlauf offen. Vorhandene CRM-Standortfreigaben, Tarifrechte und Bestandszugänge gelten weiter. Neue Marketingmodule und Arbeitszeiterfassung richten sich nach den gesonderten Freigaben im Plan.
- Phase 7 läuft lokal mit synthetischen Daten. Für diese Berichtsänderung ist keine neue Datenbankmigration erforderlich. Es wurden keine Änderungen an der Render-Vorschau vorgenommen.

## Phase 6 · Filialvergleich, Mitarbeitende und Marketing — 2026-12-17

- Professional, Enterprise und berechtigte Bestandsbetriebe können ausgewählte eigene Standorte im selben Berichtszeitraum vergleichen und aus der Tabelle zum Einzelstandort wechseln. Starter behält Einzelberichte je eigener Filiale. Der bestehende CSV-Tarif bleibt unverändert.
- Mitarbeitendenzahlen sind pro Standort verfügbar. Buchungswert, Zahlungen und Erstattungen werden nach gespeicherten Leistungspositionen centgenau verteilt. Ein Teamtermin kann bei mehreren beteiligten Personen als Abschluss erscheinen, seine Geldbeträge werden insgesamt nur einmal verteilt. Kapazität und Auslastung verwenden den Standortkalender mit Ausnahmen, Pausen und Sperren.
- Bestehendes Marketing mit Einwilligung, Entwürfen, Vorlagen und lokalen Testaufzeichnungen abgenommen. Keine Änderung der Tarifrechte, Verträge oder vorhandener Einwilligungen. Kein Live-Versand und kein Deploy.

## Phase 5 abgeschlossen, Phase 6 begonnen — 2026-12-17

- Phase 5 ist lokal abgenommen. Ein synthetischer Betriebsinhaber prüfte im angemeldeten Desktop-Browser Regelvorschau, Vorrang bei überlappenden Regeln, bestehende Buchungen, Storno, Terminabschluss, No-Show-Gebühr, Korrektur und getrennten Zahlungsstatus.
- Standortberichte bieten einen Standort- und Statusfilter, Tages-, Wochen- und Monatsauswahl sowie freie Datumsgrenzen. Buchungswert ist der gespeicherte Terminpreis nach Startdatum. Reservierte Minuten sind die Intervalllänge; abgeschlossene Leistungsminuten stammen aus den Leistungspositionen. Der offene Betrag zeigt den aktuellen Rest bestätigter und abgeschlossener Termine unter Berücksichtigung verbuchter Zahlungen, Rabatte und Guthaben.
- Zahlungseingänge und Erstattungen zählen separat nach Erfassungsdatum. Bei aktivem Filter bleiben Verkäufe ohne Terminbezug außen vor. Gutscheinabzug und Rückbuchung sind von Zahlungsmitteln getrennt. Geschätzte No-Show-Gebühren gelten nicht als Einnahmen. Kapazität nutzt die aktuellen Standardzeiten und Standortausnahmen; sie reagiert nicht auf den Berichtsstatusfilter.
- CSV folgt den bisherigen Tarifrechten und enthält dieselben neuen Standortkennzahlen. Die weitergehende Phase-6-Abnahme für Filialvergleich, Personal und Marketing folgt. Kein Deployment.

## Echte SEPA-Browserabnahme — 2026-12-17

- Der vollständige Ablauf mit echter Clerk-Development-Einladung und temporärer Stripe-Sandbox ist lokal abgenommen. Der Betreiber konnte das Dashboard bei offener SEPA-Zahlung öffnen. Nach dem Stripe-Bestätigungswebhook wurde die zuvor gesperrte kostenpflichtige API freigeschaltet. Der Betrieb blieb unveröffentlicht. Kein Render-Deployment.

## Korrigierter Geschäftskundenablauf — 2026-12-17

- Erstantrag und Statusabfrage funktionieren ohne Konto. Das System verschickt die Eingangsbestätigung mit einem befristeten Statuslink über die konfigurierte Mail-Anbindung. Die Vorgangsnummer allein zeigt den Status nicht an.
- Vollantrag und Personaleinladung führen über eine widerrufbare BeautyHub-Einladung zur gesonderten Clerk-Registrierung. BeautyHub setzt die Kontodomäne nur bei der Erstanlage anhand einer gültigen serverseitig ausgestellten Einladung. Ein bestehendes Privatkonto kann dabei nicht umgewidmet werden. Für neue Privatkonten prüft der Server verifizierte E-Mail und Clerk-AGB-Annahme, für die Geschäftsregistrierung zusätzlich das in Clerk gesetzte Passwort.
- Im Adminbereich sind Erstprüfung, Vollantrag, Endprüfung, Rückfragen, Ablehnung, Freigabe und Enterprise-Angebot nachvollziehbar. Neue Angebote enthalten Starter (39,99 EUR, ein Standort), Professional (89,99 EUR, drei Standorte) oder ein individuelles Enterprise-Angebot. Betrag und Standortgrenze werden am Zahlungsvorgang festgeschrieben. Bestehende Tarife wurden nicht umgeschrieben.
- Finalfreigabe legt einen unveröffentlichten Betrieb mit Inhaberzugang an, schreibt Aktivierungsmail und Stripe-Testauftrag vor und löst den Zahlungsversuch erst nach Commit aus. Während die Erstzahlung offen ist, bleiben Veröffentlichung, öffentliche Neubuchungen und kostenpflichtige Funktionen gesperrt. Profil, Team, Leistungen und betriebliche Einrichtung bleiben zugänglich. Eine bestätigte Zahlung hebt die Sperre auf und aktiviert den vereinbarten Tarif; sie veröffentlicht den Betrieb nicht.
- Migrationen 0067–0069 sind additiv. Die vorhandene Altbestandsvorschau bleibt schreibgeschützt. Für eine spätere Umstellung zunächst private Datensätze und aktive Betriebsrollen zählen, zwei getrennte Clerk-Identitäten verifizieren und ausschließlich einzeln freigegebene Mitgliedschaften und Mitarbeiterzuordnungen in einer Transaktion verschieben. Privatbuchungen, Favoriten, bestehende Verträge und unabhängige Mandanten bleiben dabei erhalten. Es wurde kein Altbestand umgestellt.
- Vor der Anbieterabnahme Clerk auf verifizierte E-Mail, Passwort für Geschäftskonten und ausdrückliche Annahme der bereitgestellten Rechtstexte konfigurieren. Die versionierte Geschäftszustimmung im aktuellen Build gilt für die Vorschau. Die verbindlichen Geschäfts-AGB, Datenschutzhinweise und die finale Liste konditionaler Nachweise müssen für den Livebetrieb bereitgestellt und geprüft werden. Keine Änderung an Render oder der Clerk-Dashboard-Konfiguration.

## Stripe-Testzahlungen für neue Betriebsanträge — 2026-12-17

- Migration 0066 ergänzt eine separate, an den Betriebsantrag gebundene Testzahlung. Bestehende Betriebe, Vertragsdatensätze und freigegebene Altanträge werden weder importiert noch belastet.
- Nach Einreichung des Vollantrags wählt das Geschäftskonto den Tarif und stimmt der einmaligen Testzahlung für den ersten Tarifmonat zu. Stripe Checkout im Setup-Modus sammelt Kartendaten oder das SEPA-Mandat. Der Preis wird aus den BeautyHub-Tarifen gelesen und bei Zustimmung festgeschrieben. Ein eingerichtetes Zahlungsmittel löst keine Zahlung aus.
- Die Admin-Freigabe erzeugt einen dauerhaften Zahlungsauftrag; der API-Prozess ruft Stripe erst anschließend und mit einem stabilen Idempotenzschlüssel auf. Bei zusätzlichen Kartenprüfungen setzt der Antragsteller denselben Zahlungsvorgang fort. Während SEPA verarbeitet wird, bleibt der Betriebszugang geschlossen. Eine bestätigte Zahlung erzeugt einmalig den unveröffentlichten Betrieb und aktiviert den gewählten Tarif für einen Monat. Wiederkehrende Abbuchungen und eine automatische erneute Belastung nach endgültiger Ablehnung sind nicht enthalten.
- Ohne Sandbox-Schlüssel ist der Zahlungsweg deaktiviert. Der bestehende Vorschau-Freigabeablauf bleibt verfügbar. Ein Antrag mit begonnener Stripe-Zahlungseinrichtung kann bei deaktivierter Konfiguration nicht als direkter Vorschauzugang freigegeben werden.
- Sandbox-Konfiguration erfolgt serverseitig über `BEAUTYHUB_STRIPE_TEST_SECRET_KEY`, `BEAUTYHUB_STRIPE_TEST_PUBLISHABLE_KEY`, `BEAUTYHUB_STRIPE_TEST_WEBHOOK_SECRET` und `BEAUTYHUB_STRIPE_TEST_APP_URL`. Der Webhook-Pfad lautet `/api/webhooks/stripe-test-applications`. Benötigte Ereignisse sind `checkout.session.completed` sowie `payment_intent.succeeded`, `payment_intent.processing`, `payment_intent.requires_action`, `payment_intent.payment_failed` und `payment_intent.canceled`. Der Schlüssel muss ein Stripe-Testschlüssel sein. Die App akzeptiert HTTPS oder lokales Loopback-HTTP.
- Für die Abnahme mit Stripe selbst fehlen in dieser Umgebung die Sandbox-Zugangsdaten. Die gehostete Sandbox-Abnahme und ein Render-Deployment wurden nicht ausgeführt.

## Kontentrennung und Betriebsanträge — 2026-12-17

- Neue Clerk-Identitäten beginnen als Privatkonten. „Meine Betriebe“ erscheint bei aktiver Mitgliedschaft. Die API weist die direkte Betriebsanlage zurück. Bestehende Kontodomänen und Mitgliedschaften werden bei der Migration nicht geändert.
- **Für Unternehmen** führt zum Erstantrag mit mehreren Kategorien, Inhaberangaben, Teamgröße und optionaler separater Geschäftsadresse für die Einladung. Anträge lassen sich unter **Mein Konto** verfolgen und bis zur Entscheidung zurückziehen.
- **Betriebe verwalten → Betriebsanträge** (`/admin/betriebsantraege`) bietet eine gefilterte Prüfliste, Zuständigkeit, Vollantrag, Rückfrage, Ablehnung, Freigabe und Verlauf mit Vorgangs- und Ereignis-IDs. Einladungen verfallen nach 72 Stunden, lassen sich widerrufen oder ersetzen und sind an die verifizierte Geschäfts-E-Mail gebunden. Ohne E-Mail-Anbieter kann der Admin den Link manuell weitergeben.
- Die Freigabe erzeugt atomar einen unveröffentlichten Betrieb und die Inhaber-Mitgliedschaft. Ein Konto mit gespeicherter Privatnutzung wird nicht umgewidmet. Das bisherige Onboarding und die bestehende Testtarif-Logik werden weiterverwendet. Zahlungsanbieter und Abbuchung sind dem nächsten Schritt vorbehalten.
- Migrationen 0064 und 0065 ergänzen Anträge und Prüfhistorie. Es gibt keinen Daten-Backfill. Vor Livebetrieb stehen die Prüfung echter E-Mail-Zustellung, die verbindliche Daten- und Nachweisliste sowie Aufbewahrungsregeln aus. Kein Rollout auf Render.

## Umsetzungsauftrag Phase 5 — 2026-12-17

- Die regulären Öffnungs- und Arbeitszeiten, Pausen, Ressourcensperren und Regeln für zusammengesetzte Buchungen bleiben Grundlage der Verfügbarkeit. Standortbezogene Schließtage haben Vorrang vor Sonderöffnungszeiten, danach gelten die regulären Öffnungszeiten. Personal, Pausen und Sperren schränken alle Öffnungsfenster zusätzlich ein.
- Die Tages-, Wochen- und Monatsansicht zeigt die Standortregeln mit Text und Farbmarkierung. Vor dem Anlegen zeigt die Vorschau betroffene bestätigte Buchungen. Der Server prüft die Anzahl beim Speichern erneut. Bestehende Buchungen bleiben bestehen. Änderungen an Ausnahmen werden mit der handelnden Person protokolliert.
- Der Statusdialog trennt Abschluss, Nichterscheinen und Storno. Neue Statuswechsel dokumentieren die Herkunft und sind auditierbar. Inhaber können unverbuchte No-Shows nach Terminende korrigieren. Vorgänge mit Zahlungen oder einem Checkout-Gutschein erfordern eine gesonderte Abrechnungsprüfung. Ein No-Show speichert die geschätzte Gebühr, ohne eine Zahlung auszulösen.
- Kalender und anstehende Termine zeigen den Zahlungsstatus aus dem bestehenden Zahlungsjournal getrennt an. Die Zusammenfassung lädt Zahlungsbewegungen, Erstattungen und Guthaben gebündelt für die angezeigten Termine. Die additive Migration 0062 lässt die Herkunft historischer Statuswechsel offen. Migration 0063 ergänzt Standortausnahmen.
- Lokal umgesetzt und automatisiert geprüft. Eine angemeldete Browserabnahme der neuen Ansichten und ein Render-Deployment stehen aus.

## Recovery snapshot — 2026-11-24

- **Current milestone:** Stage 10 — Integration and release readiness, complete for local development. Production launch gates remain open. Stage 9 is complete for local development. Stage 8 is complete for local development. Stage 7 is complete for local development. Stage 6 is complete for local development. Stage 5.5 is complete for local development.
- **Calendar:** Owners and managers can create manual and walk-in appointments, apply staff filters, and reschedule using either a date drop target or the Move button. Both paths require selection and confirmation of an available time. A stale-screen guard and the shared PostgreSQL conflict checks protect the appointment. Customer accounts see business-side changes on the same booking.
- **Staff:** Owners and managers can maintain weekly breaks alongside working hours, assignments, resources and one-off absences. Breaks affect public and internal availability, and conflicting breaks cannot replace a confirmed appointment.
- **Private CRM:** Tenant-scoped search, contact preferences, private notes, tags, completed-visit segmentation, explicit appointment history links and private PDF attachments. CRM records are separate from consumer accounts, including when an appointment is linked.
- **Verification:** 66 unit and API tests passed against PostgreSQL 17 through migration 0010. Desktop and mobile headless browser acceptance covered a calendar move, recurring break, customer record, appointment link and PDF upload. API generation, type checking, lint and the production build passed. The user-facing local preview is stopped.
- **Stage 5.5 pricing:** Businesses can configure professional choice and per-professional price and duration overrides. Public and manual booking show the exact amount for each selected slot, and confirmation stores the quote. Automatic booking can assign sequential services to different professionals and reserve each staffed interval. The Stage 5.5 PostgreSQL suite passed 68 tests through migration 0016.
- **Next implementation action:** The booking summary shows the selected offerings and, once a slot is chosen, the exact price, staff, address, start and end, and calculated fees. Task B adds private appointment notes, a seven-day availability calendar, grouped service browsing, and separately configurable online rescheduling notice. Task C adds public contact and map links plus stored, sortable reviews. Task D now has private calendar downloads. Transactional emails are captured locally with delivery tracking and retries. Signed-in desktop and mobile acceptance verified the four-service booking and all six captured lifecycle messages. The calendar now records cash and simulated card deposits and settlements. It also records partial or full refunds against individual payments and downloads internal payment receipts. The daily appointment ledger reports receipts, refunds, and net movements by location and payment method, with a counted-cash comparison. Completed appointment checkout supports fixed discounts with a recorded reason and a positive remaining payment. Retail checkout records manually entered line items and generates internal receipts. Retail sales appear in daily reconciliation. Staff can record partial and full retail refunds against the original sale. Owners and managers can issue fixed, single-use promotional vouchers for either checkout. Customers can view their own appointment payment and refund history. See POS_FISCAL_GAPS.md for production tax, TSE, export and receipt gaps. Stage 7 now includes the location catalog, direct stock receipts, corrections, and low-stock indicators. Location supplier contacts and multi-item orders are implemented with atomic full receiving. Retail checkout can select catalog items and deduct stock transactionally. Partial deliveries apply only the received quantities and keep the remaining order open. The inventory catalog has optional purchase costs, and new orders keep a purchase-cost snapshot. The location report shows units, low stock, units without a cost, and estimated value using current recorded costs.

- **Stage 8 marketing:** Editable drafts, per-business marketing consent, audience counts, draft copying, and local campaign capture are implemented. Captured messages include an account preference link. Owners and managers can also create and update business-scoped templates and use them to start independent drafts. Campaigns, reminders, and opted-in follow-ups use development capture. Live campaign delivery requires provider approval.

- **Stage 8 reviews:** Customers can publish one rating and optional comment per completed appointment from their account. Published reviews appear on the salon profile and contribute to its rating summary. Owners and managers can publish, edit, and clear public replies in the Marketing workspace. Signed-in users can privately report a published review with a reason and optional details. Reports leave the review visible while awaiting a moderation decision. Platform administrators can dismiss reports, hide reviews from public listings and rating summaries, and restore hidden reviews. Moderation decisions are audited.

- **Stage 8 loyalty:** Businesses can set a fixed points award per completed account booking. Points are recorded once at completion, and customers see balances by business. Rates start at zero and apply prospectively. Customers can exchange 50 points for a 5 EUR appointment voucher and simulate a fixed-term service-package purchase. The business can use a package visit on an eligible completed booking with no prior payments. Development capture supports 24-hour appointment reminders. Businesses can issue transferable single-use gifts. Fixed-term customer memberships include a set number of visits and support manual renewal after expiry.

- **Stage 9 analytics:** The Berichte workspace shows bookings, recorded receipts and refunds, completed staff service minutes, current inventory and aggregate local campaign captures. Dates follow each location’s time zone for bookings and checkout movements. Campaign metrics use Europe/Berlin and cover the entire business. Location utilization is calculated from current schedules, recurring breaks, and booking blocks.

- **Stage 9 SaaS:** Platform administrators configure plan prices, location quotas and the Professional trial. Business owners manage simulated 30-day subscriptions and view their billing history in Organisation. Location quotas apply transactionally to new locations. Existing sites remain accessible after cancellation, expiry or a downgrade. Pre-existing businesses retain legacy access until they choose a plan.

- **Stage 9 platform businesses:** Platform administrators can search, verify, suspend and reactivate businesses. Verification appears on the public salon profile. Suspended businesses are excluded from public discovery and online bookings. Internal workspaces and existing booking records remain accessible. Reactivation restores only locations that were configured for publication. Status changes are audited.

- **Stage 9 platform customers:** Platform administrators can search customer accounts, view open and reviewed deletion requests, and record review acknowledgments. The review stores the administrator, request timestamp and review timestamp. Accounts and requests remain accessible after acknowledgment. Account erasure remains part of Stage 10.

- **Stage 9 support:** Customer accounts can submit private cases and replies. Platform administrators can filter the queue, reply, close cases and reopen them. Status changes are recorded in the conversation with the acting administrator stored internally.

- **Stage 9 platform overview:** Platform administrators can view aggregate reports and pause new business registrations or support cases. Only booking and simulated billing metrics use the Berlin date range. Account, business, subscription and support totals show the current state. Pausing intake preserves existing conversations and businesses. Settings changes record the acting administrator and previous and current values.

- **Stage 9 reporting detail:** Service rows show completed service counts and net appointment receipts. Staff rows show attributed net receipts alongside completed visits and service minutes. Split appointments allocate receipts and refunds by the booked line prices and preserve total cents. Customer reporting classifies distinct accounts by their first completed visit across the business.

- **Stage 9 capacity:** Date- and location-filtered utilization shows occupied minutes within scheduled, unblocked staff time. The estimate uses current recurring schedules and clips confirmed and completed bookings to available windows. The historical schedule may have been different.

- **Stage 10 first checks:** Account downloads include booking and payment activity, favorites and waitlist, loyalty, packages, reviews, marketing consent and support cases. The browser downloads the file without keeping it in the query cache. The PostgreSQL restore rehearsal used only a disposable development database. Production account erasure, retention policy, target infrastructure verification and production approvals remain open.

- **Stage 10 deletion safeguards:** Customers can withdraw their current deletion request. The request timestamp protects a newer request from stale withdrawal or review. Platform administrators can inspect related record counts for active requests. Review acknowledgments remain in the database after withdrawal.

- **Stage 10 local erasure rehearsal:** Platform administrators can erase reviewed, verified synthetic accounts in local development. A digest blocks automatic recreation of the local profile. Active business memberships, purchased packages, and database retention constraints block deletion.

- **First local platform administrator:** The existing verified Clerk Development identity was matched by its provider user ID and granted the first platform administrator role in the local BeautyHub database. Migration 0044 adds the audit table. The database-only script `scripts/bootstrap-platform-admin.sql` accepts the explicit `clerk_user_id` psql variable. A trusted database operator verifies that ID in the configured Clerk instance before running the script. The grant and audit event commit together. The event records the local target, database role and timestamp. A repeat for the active bootstrapped identity is a no-op. The local dashboard is available at http://localhost:18082/admin/plattform.

Recover from ROADMAP.md and TEST_REPORT.md. Booking, staff operations and CRM routes are in `artifacts/api-server/src/routes/`. See BROWSER_ACCEPTANCE.md for isolated browser fixtures.


## 2026-12-16 · Umsetzungsauftrag Phase 1A

- Lange Kontaktadressen umbrechen in der Betriebsübersicht und in der Onboarding-Zusammenfassung.
- `GET /api/me` und `GET /api/auth/session` fordern den Abgleich von primärer E-Mail und Verifizierungsstatus mit Clerk ausdrücklich an. Der bisherige implizite Pfadvergleich verfehlte den Profilaufruf in der unter `/me` eingebundenen Middleware.
- Lokale Capture- und Queue-Prüfungen decken Bestätigung, Umbuchung, Betriebsstorno und Kundenstorno ab. Der gemeldete Zustellausfall in der gehosteten Umgebung bleibt offen.
- Phase 1B folgt nach Freigabe der Regeln für bestehende Mischkonten.


## 2026-12-16 · Kontentrennung Phase 1B · Vorbereitung

- Migration 0052 ergänzt `users.account_domain` als optionales Feld mit den Werten `consumer` und `business`. Ein NULL-Wert steht für einen noch nicht zugeordneten Altbestand. Die Migration enthält keinen Backfill.
- Die Nur-Lese-Vorschau steht unter **Kundenkonten und Löschanfragen** sowie unter `GET /api/admin/account-migration-preview` für bestehende Plattformadmins zur Verfügung. Sie zeigt IDs, Firmenmitgliedschaften, Mitarbeiterzuordnungen, offene Einladungen und Anzahlen privater Datensätze. Die Vorschau verwendet Cursor-Seiten mit höchstens 20 Konten.
- Die Zuordnung verifizierter Zielkonten, Domänenregeln für den Zugriff und die eigentliche Umstellung sind spätere Schritte. Bestehende Konten und Daten dürfen erst nach einer separaten Freigabe umgestellt werden.

- Der lokale Probelauf mit zwei getrennt angemeldeten und verifizierten Clerk-Development-Testidentitäten war erfolgreich. Die Freigabe für genau einen Pilotfall in der Render-Vorschau liegt vor. Die angemeldete Render-Kundenverwaltung zeigt die lokal implementierte Nur-Lese-Vorschau noch nicht. Ein Quell- und Zielkonto konnten dort daher noch nicht verifiziert werden. Es wurde kein Konto umgestellt.
- Für ein ausgewähltes Kontopaar zeigt `scripts/preview-account-split.sql` in einer PostgreSQL-Nur-Lese-Transaktion die betroffenen aktiven Firmenrollen, Personalzuordnungen, Anzahlen privater Datensätze und Sperrgründe. Die separate Bestätigung der Clerk-Identitäten bleibt Voraussetzung für eine Umstellung.


## 2026-12-16 · Phase 2 · Tarifrechte und Bestandsschutz

- Standortnutzung und Kapazitätsentscheidung verwenden dieselbe Tarifregel. Der bestehende Bericht bleibt als gemeinsamer Standortbericht verfügbar.
- Marketingkampagnen einschließlich Vorlagen und die betriebliche Treueprogrammverwaltung waren bisher tarifübergreifend verfügbar. Für neue Betriebe erfordern sie einen aktiven Professional- oder Enterprise-Tarif oder die Professional-Testphase. Die Prüfung läuft nach der Mandanten- und Rollenprüfung.
- Migration 0053 bewahrt den bisherigen Zugriff für alle Betriebe, die bei Anwendung der Migration bereits bestehen. Neue Betriebe erhalten den Tarifstandard. Kundeneinwilligungen, Treuekonten und Einlösung bestehender Prämien bleiben über die bisherigen Abläufe zugänglich.
- Die Mitarbeitendenauswertung nutzt dieselbe Tarifprüfung und denselben Bestandsschutz. Bei Upgrade-Bedarf berechnet die API keine Mitarbeitendenkennzahlen. Der Standortbericht bleibt zugänglich.
- Weitere erweiterte Berichte und Exporte, individuelle Mitarbeiterrechte, filialübergreifende Kundenverwaltung, eigenständige Rabattaktionen sowie vertragliche Enterprise-Leistungen benötigen einen eigenen Funktionsabgleich. Der gemeinsame Standortbericht und andere bestehende Basisabläufe wurden nicht pauschal eingeschränkt.

- Der neue Standortbericht-CSV ist ab Professional freigeschaltet. Eine gemeinsame Standortauswertung ist ab Professional oder mit Bestandsschutz verfügbar. Starter kann jeden eigenen Standort einzeln auswerten. Vorhandene Belegdownloads, personenbezogener Datenexport, CRM-Anhänge und die Basisrollen bleiben verfügbar. Individuelle Personalrechte und eine filialbezogene Kundenkartei benötigen eigene Berechtigungs- und Datenmodelle.


## 2026-12-16 · Phase 2 · Individueller CRM-Filialzugriff

- Inhaber vergeben und widerrufen einen lesenden Zugriff auf die Kontakte einer einzelnen eigenen Filiale pro aktiver Mitarbeiter-Mitgliedschaft. Für den neuen Zugriff ist ein aktiver Professional- oder Enterprise-Tarif oder die Professional-Testphase erforderlich. Bei Tarifablauf oder Downgrade pausiert der neue Zugriff. Widerruf bleibt verfügbar.
- Inhaber ordnen Kundenprofile ausdrücklich einer Filiale zu. Die additive Migration 0054 legt leere Freigaben und eine optionale, indexierte Filialzuordnung an. Alle vorhandenen CRM-Datensätze behalten ihre bisherige Sichtbarkeit für Inhaber und Manager. Nicht zugeordnete Profile erscheinen nicht in der Mitarbeiteransicht.
- Der dedizierte Mitarbeiter-Endpunkt liefert ausschließlich Name, Kontaktangaben und Kontaktpräferenz. Bestehende Manager-Endpunkte für Änderungen, Notizen, Termine und Dateien behalten ihre Rollenprüfung. Die Suche und Ausgabe bleiben mandantenbezogen und auf 100 Kontakte begrenzt.
- Freigaben und Widerrufe erzeugen Audit-Ereignisse. Deaktivierung, Rollenwechsel und Annahme einer neuen Einladung entfernen die bisherige Einzelfreigabe. Die Bedienoberflächen sind unter Mitarbeitende für Inhaber und Kunden für Mitarbeitende erreichbar.


## 2026-12-16 · Phase 2 · Mehrere CRM-Filialfreigaben

- Inhaber vergeben und widerrufen den Lesezugriff pro Mitgliedschaft und Filiale über einzelne Kontrollkästchen. Jede Änderung betrifft genau eine Zuordnung. Wiederholte Änderungen erzeugen keine doppelten Freigaben oder Audit-Ereignisse. Audit-Einträge enthalten Mitgliedschaft und Filiale.
- Migration 0055 wechselt auf den zusammengesetzten Primärschlüssel aus Mitgliedschaft und Filiale. Vorhandene Zuordnungen bleiben erhalten. Die Mitarbeiterabfrage begrenzt das Ergebnis auf die ausdrücklich freigegebenen Filialen. Tarifprüfung und bestehende Inhaber- und Managerrechte gelten weiter.


## 2026-12-16 · Phase 2 · Tarifabgleich der vorhandenen Funktionen

- Der erweiterte CRM-Filter nach abgeschlossenen Besuchen verwendet ab jetzt die Tarifprüfung. Bestandsbetriebe behalten den Zugriff. Namens-, Kontakt- und Schlagwortsuche bleiben Basisfunktionen. Die Tarifübersicht zeigt die Rechte für Besuchsfilter und individuelle Filialfreigaben sowie einen Kontaktweg für Enterprise-Konditionen.
- Kein Live-Billing eingerichtet. Konkrete Vertragsleistungen für Enterprise und optionale neue Module benötigen eine Produktspezifikation. Bestehende Tarife, Preise und Downgrade-Verhalten bleiben unverändert.

## 2026-12-16 · Phase 3 · Ortsvorschläge

- Die Adresseingabe bietet Stadt-/Stadtteil-Paare aus dem öffentlichen deutschen BeautyHub-Katalog an. Migration 0056 indexiert die PLZ-Abfrage. Manuelle Eingabe bleibt möglich. Koordinaten lassen sich in den Kartenpositionsdetails korrigieren.
- Die Startseite bietet eine explizite Stadtauswahl. Die bisher unsortiert nach Nähe oder Beliebtheit dargestellten Empfehlungen sind als Salonübersicht beschriftet. Nach Auswahl wird der Ort an die bestehende Suche übergeben.
- Flächendeckende PLZ-Daten, adressgenaues Geocoding, Distanzsuche, Galerieauswahl und weitere Phase-3-Abnahmen bleiben offen. Die Ortsvorschläge übernehmen keine Koordinaten.


## 2026-12-16 · Phase 3 · Geocoding, Umkreis und öffentliche Galerie

- Die Adressmaske bietet eine ausdrücklich ausgelöste Geschäftsadressprüfung an. Geoapify benötigt den serverseitigen Schlüssel `GEOAPIFY_API_KEY` in der lokalen Umgebung oder Render. Die API hat ein Zeitlimit, eine Begrenzung pro Konto und akzeptiert nur passende Gebäudetreffer mit ausreichender Genauigkeit. Nach ausdrücklicher Übernahme prüft der Server die an Betrieb, Adresse und Position gebundene Bestätigung. Migration 0058 speichert Gebäudegenauigkeit oder manuelle Zuordnung. Ohne Schlüssel oder geeigneten Treffer bleibt die manuelle Eingabe möglich.
- Die Services-Seite bietet eine freiwillige Umkreissuche von 5 bis 100 km an. Eine gewählte Stadt hat Vorrang. Die API filtert veröffentlichte Standorte anhand ihrer gespeicherten Position und sortiert nach Luftlinie. Gerätekoordinaten stehen ausschließlich im Suchrequest-Body und ohne Servercache; sie werden nicht gespeichert.
- Migration 0057 erhält die öffentlich sichtbaren Fotos bestehender Standorte bis zur ersten ausdrücklichen Auswahl. Neue Standorte können bis zu vier Bilder aus ihrer bestehenden Bibliothek auswählen und sortieren. Titel-, Leistungs- und Lagerbilder behalten ihre vorhandenen Zuordnungen.
- Dokumentation des Adressdienstes: [Geoapify Forward Geocoding](https://apidocs.geoapify.com/docs/geocoding/forward-geocoding/).


## 2026-12-17 · Phase 3 und Einstieg Phase 4

- Suchkarten und Profile zeigen die Zusammenfassung veröffentlichter BeautyHub-Bewertungen abgeschlossener Termine. Moderierte oder noch nicht veröffentlichte Bewertungen zählen nicht. Bestehende Betriebe erhalten dieselbe Anzeige.
- Profile filtern Leistungen nach vorhandenen betrieblichen Leistungsgruppen. Alle und Ohne Gruppe bleiben anwählbar. Neue Such- und Profilnavigation beginnt oben. Browser-Zurück und der Buchungsanker behalten ihre Funktion.
- Aktive Terminpakete erscheinen auf dem Profil des zugehörigen Standorts. Der bisherige simulierte Kauf und die Abrechnung bleiben unverändert. Mehrleistungs-Pakete, Warenkorb, Gutscheinabzug und Zahlungsanbieter gehören zum weiteren Phase-4-Umfang.
- Plattformadmins können unter Betriebe verwalten einen Tarif mit Laufzeit freischalten. Die Freischaltung wird protokolliert und erzeugt keinen Abrechnungseintrag. Ein laufender höherer Tarif wird nicht überschrieben. Bestandsschutz bleibt standardmäßig aktiv und lässt sich beim Freischalten gezielt pro Betrieb ablösen. Es wurde keine Sammelumstellung durchgeführt.


## 2026-12-17 · Phase 4 · Mehrleistungs-Pakete und Preisvorschau

- Migration 0059 ergänzt standortbezogene Buchungsbündel. Die vorhandenen Mehrfachkarten und Mitgliedschaften behalten ihre Daten und Abläufe.
- Im Betriebsportal unter Marketing lassen sich Entwürfe mit zwei bis acht Positionen und mindestens zwei unterschiedlichen Leistungen anlegen, bearbeiten, veröffentlichen und pausieren. Jede Position kann eine passende Variante enthalten. Der Server prüft Standort und Varianten und blendet Angebote aus, sobald eine Position nicht mehr online buchbar ist.
- Die öffentliche Preisvorschau verwendet den gespeicherten Paketpreis in Cent und die vorhandene Preis- und Dauerberechnung für Einzelpositionen. Die Vergleichssumme und eine positive Ersparnis erscheinen nur ohne mitarbeiterabhängige Preise. Pufferzeiten fließen in die serverseitig berechnete belegte Dauer ein.
- Für den nächsten Schritt muss der standortbezogene Warenkorb dieselbe Bündelauswahl und Terminprüfung verwenden. Der Checkout muss die aktuelle Paketversion und den Betrag nochmals serverseitig prüfen, einen unveränderlichen Buchungssnapshot speichern und Gutscheinabzug vor Fälligkeit berechnen. Die aktuelle öffentliche Ansicht ist eine Preisvorschau.


## 2026-12-17 · Phase 4 · Standortbezogener Warenkorb

- Kund:innen übernehmen ein Mehrleistungs-Paket vom Salonprofil in den Warenkorb dieses Standorts. Sie prüfen verfügbare Tage, Fachkräfte und Startzeiten mit dem vorhandenen Buchungskalender. Der Server lädt Paketpositionen und Festpreis aus dem veröffentlichten Angebot. Beim Entfernen des Pakets erscheint die vorherige Einzelauswahl.
- Die Preis- und Terminvorschau reserviert keinen Termin. Bestehende Einzelbuchungen behalten ihren Bestätigungsablauf. Gutscheinabzug und verbindlicher Paket-Checkout folgen in Phase 4.


## 2026-12-17 · Phase 4 · Gutscheinvorschau im Paket-Warenkorb

- Angemeldete Kund:innen können nach der Terminauswahl einen Gutschein für das gewählte Paket prüfen. Der Server liest den veröffentlichten Paketpreis und verwendet dieselbe betriebs- und kontobezogene Gültigkeitsprüfung wie die bestehende Kasseneinlösung. Die Prüfung ist lesend, pro Konto begrenzt und verwendet einheitliche Fehler für ungültige, abgelaufene, eingelöste oder fremde Codes.
- Die Vorschau zeigt Abzug, Zahlbetrag und bei Wertgutscheinen das rechnerisch verbleibende Guthaben. Ein Paketpreiswechsel erfordert eine neue Prüfung. Abzug und Restguthaben sind unverbindlich. Es wird kein Gutschein reserviert oder eingelöst.
- Nächster Schritt ist der verbindliche Paket-Checkout mit erneuter Slot-, Preis- und Gutscheinprüfung, Buchungssnapshot und atomarer Verbuchung. Die tatsächliche Teilguthabenbuchung benötigt ein persistentes, mit der bisherigen Kasse konsistentes Guthabenmodell.


## 2026-12-17 · Phase 4 · Verbindlicher Paket-Checkout

- Migration 0060 ergänzt einen unveränderlichen Checkout-Datensatz in der Buchung und den aktuellen Stand von Wertgutscheinen. Altgutscheine ohne Restwertspalte verwenden bis zur ersten Verwendung ihren ursprünglichen Betrag. Einlösestatus und bisherige Kassenabläufe bleiben nutzbar.
- Der Buchungsserver prüft Paketversion, Preis, Termin, Personal und Buchungsbedingungen erneut. Gutscheinguthaben wird unter Zeilensperre geändert. Buchung, Gutscheineinlösung, Ressourcen und Bestätigungsereignis werden gemeinsam gespeichert. Eine Wiederholung mit demselben Schlüssel erzeugt keine zweite Einlösung.
- Wertgutscheine bleiben bis zur Ausschöpfung mit demselben Code verwendbar. Rabattcodes bleiben Einmalcodes. Der Kassenabgleich berücksichtigt den bereits beim Checkout angewandten Betrag. Bestätigung und Zahlungsübersicht weisen Gutscheinabzug und offenen Betrag aus.
- Der offene Betrag ist vor Ort fällig. Die bisherige simulierte Zahlungsmethode dient weiterhin der Buchungsvoraussetzung. Eine automatische Gutscheinrückbuchung bei Storno benötigt eine separat definierte Regel.


## 2026-12-17 · Phase 4 · Wertgutschrift bei Paketstorno

- Bei rechtzeitiger Kundenstornierung oder einer Absage durch den Betrieb wird der verwendete Wertgutscheinbetrag auf denselben Gutschein zurückgebucht. Bei verspäteter Kundenstornierung wird die Gebühr aus der gespeicherten Richtlinie vom verwendeten Gutscheinbetrag abgezogen. Nur der positive Rest wird gutgeschrieben. Einmal-Rabatte werden nicht in Guthaben umgewandelt.
- Migration 0061 speichert die Gutschrift mit der Buchungs-ID als eindeutigem Schlüssel. Storno, Gutschrift, Gutscheinstand und Benachrichtigung werden gemeinsam gespeichert. Die Gutscheinsperre serialisiert Rückbuchung und Einlösung auch bei unterschiedlichen Terminen. Die ursprüngliche Gültigkeitsfrist gilt weiter. Bereits stornierte Termine wurden nicht rückwirkend geändert.
- Zahlungsverlauf und Stornobestätigung weisen die Gutschrift aus. Im stornierten Paket verbleibt höchstens die bestehende Stornogebühr als Forderung, abzüglich des einbehaltenen Gutscheinbetrags. Es wird keine automatische Kartenbelastung oder Barerstattung ausgelöst.


## 2026-12-17 · Phase 4 · Zahlungsstatus und Transaktions-E-Mails

- Der Paket-Checkout erfasst die verbindliche Terminbuchung mit Zahlung vor Ort. Die vorhandene simulierte Zahlungsmethode ist weiterhin Voraussetzung im Buchungsablauf. In der Kasse kann Personal Barzahlungen erfassen oder die vorhandene Kartensimulation verwenden. Ein Echtzahlungsprovider, Live-Webhooks und echte externe Transaktionen sind nicht Bestandteil dieser Abnahme.
- Kundenkonto und Kasse zeigen für Paketbuchungen einen vom Terminstatus getrennten Zahlungsstatus. Der Status berücksichtigt offenen Betrag, Teilzahlung, erfasste Zahlung und Erstattungen. Ein mit Gutschein gedeckter Termin zeigt keinen offenen Betrag, ohne einen Zahlungseingang zu behaupten.
- Deutsche und englische Bestätigungen nennen Paket, Leistungen, Termin, Standort, Abruflink, Gutscheinabzug und den bei Buchung offenen Vor-Ort-Betrag. Stornobestätigungen nennen die tatsächlich angewandte Gebühr und die Wertgutschrift. Beides läuft über die vorhandene Transaktions-Outbox.
- Phase 4 ist für den freigegebenen lokalen Vorschau- und Simulationsumfang abgeschlossen. Ein produktiver Zahlungs- oder Mailversand benötigt separate Anbieterfreigabe und Live-Abnahme.

## Kontolöschung und Betriebsstilllegung

Privatkonten können unter **Mein Konto → Deine Daten** nach erneuter Anmeldung selbst gelöscht werden. Der Zugang endet sofort. Die Clerk-Löschung wird im Hintergrund wiederholt, falls Clerk vorübergehend nicht erreichbar ist. Termin- und Abrechnungshistorie kann unter einer internen Kennung erhalten bleiben. Der Dialog weist auf weiterhin vereinbarte Termine hin. Freiwilliges Freitext-Feedback ist getrennt gespeichert und nach spätestens 90 Tagen zur automatischen Bereinigung vorgesehen.

Betriebsinhaber beantragen die Stilllegung unter **Meine Betriebe → Organisation**. Der Betrieb wird sofort für neue Buchungen und reguläre Dashboard-Aktionen gesperrt. Im Management Center bearbeitet der Plattform-Owner unter **Stilllegungen und Löschfeedback** offene Termine einzeln, bestätigt die Abwicklung offener Forderungen oder Erstattungen und schließt anschließend den Vorgang ab. Der Verlauf enthält die interne Freigabe. Bereits bei einem Zahlungsdienst eingeleitete Zahlungen und externe Erstattungen müssen separat abgeglichen werden.
