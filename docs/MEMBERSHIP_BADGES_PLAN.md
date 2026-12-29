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
