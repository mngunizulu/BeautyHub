# Mitgliedschaften und Badges

## 1. Mitgliedschaften als eigener Bereich

- Betriebe verwalten Clubs im Betriebsdashboard. Ein Club gehört genau einem Betrieb. Ein Club hat einen Namen, eine Beschreibung, Gültigkeitsregeln und optional ein Badge.
- In der ersten Ausbaustufe kann ein Betrieb ein Privatkonto einladen. Die Mitgliedschaft wird nach Annahme aktiv. Der Betrieb kann sie beenden, der Kunde kann austreten. Änderungen werden mit Zeitpunkt und Rolle protokolliert.
- Ein eindeutiger Datensatz je Club und Kundenkonto verhindert doppelte Mitgliedschaften. Das Backend prüft den Betriebszugang und die Tarifrechte. Kunden können ihre eigenen Einladungen und Mitgliedschaften sehen.
- Vor der Umsetzung festlegen, in welchen Tarifen die Clubverwaltung enthalten ist und ob Einladungen per E-Mail oder ausschließlich im Konto erscheinen sollen.

## 2. Badges und Sichtbarkeit

- Ein Badge wird aus einer aktiven Mitgliedschaft abgeleitet. Ablauf oder Austritt entfernen es aus der aktiven Anzeige.
- Badges sind standardmäßig privat. Für die spätere Anzeige im öffentlichen Kundenprofil wählt der Kunde je Badge, ob es sichtbar sein soll. Die öffentliche Schnittstelle liefert nur freigegebene Badges und öffentlich freigegebene Profildaten. Änderungen der Freigabe und Konto- oder Betriebsstilllegung werden serverseitig berücksichtigt.
- Profilbilder können unabhängig davon ergänzt werden. Upload, Vorschau, Löschung und Sichtbarkeit sind getrennt zu planen.

## 3. Abnahme und spätere Bezahlfunktion

- Lokal prüfen, dass Betreiber fremder Betriebe keine Mitgliedschaften verwalten können. Annahme, Austritt, Ablauf, doppelte Einladung und Widerruf der öffentlichen Sichtbarkeit im Browser testen.
- Kostenpflichtige Kundenabos als spätere Erweiterung freigeben. Vorher Vertragsablauf, Zahlungsweg, Kündigung, Erstattungen und Buchungsrechte festlegen. Bestehende Terminpakete und Treueguthaben bleiben eigenständige Funktionen.

## 4. Einmaliger Club-Pass im Stripe-Testmodus

- Unter **Meine Betriebe → Kunden → Kundenclubs** schaltet der Inhaber den bezahlten Club-Pass je Club ein oder aus. Ohne Pass sind neue Einladungen kostenlos. Der Betrieb legt Gesamtpreis in Euro, Laufzeit in Tagen, seine Vertragsdaten und die enthaltenen Vorteile fest.
- Preis, Laufzeit und Vertragsdaten werden je Einladung gespeichert. Änderungen am Angebot gelten ab der nächsten Einladung. Im Kundenkonto stehen die Konditionen vor dem Checkout. Die Mitgliedschaft und ihr Badge werden erst nach Zahlung aktiviert. Der Pass endet automatisch. Wiederkehrende Abbuchungen und automatische Buchungsrabatte sind spätere Schritte.
- Lokal mit dem vorhandenen Stripe-Testschlüsselsatz, einer Loopback-Adresse in `BEAUTYHUB_STRIPE_TEST_APP_URL` und `BEAUTYHUB_STRIPE_TEST_CLUB_PASSES=1` aktivieren. Der Betrieb richtet unter **Stripe Connect einrichten** ein deutsches Sandbox-Händlerkonto ein. Der Karten-Checkout belastet dieses verbundene Konto direkt. Für die Webhook-Verarbeitung zusätzlich das Signaturgeheimnis eines Connect-Test-Webhooks in `BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET` setzen. Der Endpunkt lautet `/api/webhooks/stripe-test-club-passes`. Die unterstützten Ereignisse sind `checkout.session.completed` und `checkout.session.expired`.

### Club-Pass in der Render-Vorschau aktivieren

Erst nach lokaler Abnahme im Vorschau-Dienst aktivieren. Vorhandene Stripe-Sandbox-Schlüssel und den Abo-Webhook beibehalten. In derselben Stripe-Sandbox ein separates Ereignisziel für verbundene Konten (Snapshot-Ereignisse) anlegen. Die Ereignisse sind checkout.session.completed und checkout.session.expired. Die Ziel-URL endet auf /api/webhooks/stripe-test-club-passes.

- BEAUTYHUB_STRIPE_TEST_CLUB_PASSES=1
- BEAUTYHUB_STRIPE_TEST_CLUB_PASSES_PREVIEW_ORIGIN=https://beautyhub-qxmx.onrender.com
- BEAUTYHUB_STRIPE_TEST_APP_URL=https://beautyhub-qxmx.onrender.com
- BEAUTYHUB_STRIPE_TEST_CONNECT_WEBHOOK_SECRET erhält das Signaturgeheimnis des separaten Ereignisziels.

Die beiden URLs müssen mit RENDER_EXTERNAL_URL übereinstimmen. Der Vorschau-Betrieb richtet sein Händlerkonto über Bookity ein. Die lokale Datenbank und die Render-Datenbank verwalten ihre Händlerzuordnung jeweils separat.
