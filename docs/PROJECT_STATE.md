# Project state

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
