# BeautyHub · Kurzanleitung

BeautyHub ist eine Web-App für Beauty-, Wellness- und Pflegedienstleistungen. Kund:innen finden Betriebe und buchen Termine. Betriebe verwalten ihre Angebote und Buchungen. Das BeautyHub-Team bearbeitet Betriebsanträge und verwaltet interne Zugänge.

## Für Kund:innen

1. **Betrieb finden.** Öffne **Services** und suche nach Ort, Leistung oder Betriebsname. Du kannst nach Kategorie, Preis und Datum filtern. Die Karte zeigt die Standorte der Betriebe mit hinterlegten Koordinaten.
2. **Termin buchen.** Öffne ein Betriebsprofil und wähle unter **Termin buchen** die gewünschten Leistungen. Wähle im **Terminkalender** einen Tag, bei Bedarf eine Fachkraft und anschließend eine freie Uhrzeit. Prüfe den Preis und die Buchungsbedingungen und bestätige den Termin.
3. **Termine und Favoriten verwalten.** Unter **Mein Konto → Meine Termine** findest du deine Buchungen. Dort kannst du sie innerhalb der angezeigten Fristen umbuchen oder stornieren. Über das Herz im Betriebsprofil speicherst du einen Favoriten. Die Sprache für Termin-E-Mails stellst du im Profil ein.

## Für Betriebe

1. **Betrieb beantragen.** Öffne **Für Unternehmen** und reiche einen Erstantrag ein. Nach der Prüfung erhältst du eine Einladung zum Vollantrag. Lege darüber dein separates Geschäftskonto an und ergänze die benötigten Angaben.
2. **Online-Buchungen vorbereiten.** Im Betriebsdashboard legst du Standorte, Leistungen, Preise, Dauer und Pufferzeiten fest. Weise Leistungen unter **Mitarbeitende** den passenden Fachkräften zu und hinterlege ihre Arbeitszeiten und Pausen. BeautyHub berechnet daraus freie Termine. Einzelne Startzeiten kannst du für die Online-Buchung ausblenden.
3. **Betrieb führen.** Im **Kalender** siehst du Buchungen und kannst Termine verschieben oder stornieren. In der **Galerie** lädst du Fotos hoch. Kundenkartei, Berichte, Gutscheine und Marketing sind je nach Tarif und Rolle verfügbar.

## Für das BeautyHub-Team

Das **Management Center** öffnet sich über `/ops` des laufenden BeautyHub-Stacks. Melde dich mit einem freigeschalteten internen Konto an. Der Plattform-Owner vergibt Teamrechte und sieht Änderungen im Auditverlauf. Unter **Betriebsanträge** kann die Betriebsbetreuung einen Vorgang öffnen, einen Schritt auswählen und die deutsch- oder englischsprachige E-Mail vor der Bestätigung prüfen. Im lokalen Aufzeichnungsmodus wird die Nachricht zur Kontrolle gespeichert.

## Hinweise zum aktuellen Stand

- Für neue Privatkonten in Clerk Development steht die Abnahme der AGB-Zustimmung noch aus.
- Mastercard und SEPA für die erste Betriebszahlung wurden im Stripe-Testmodus geprüft.
- Der interne E-Mail-Ablauf ist auf lokale Aufzeichnung ausgelegt. Der Funktionsumfang der Render-Vorschau hängt vom dort bereitgestellten Stand ab.

