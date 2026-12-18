# Test report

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
