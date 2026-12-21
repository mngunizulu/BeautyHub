# Lösch- und Aufbewahrungsplan für die BeautyHub-Vorschau

Entwurf zur Freigabe. Die Fristen sind Vorschläge. Derzeit laufen dafür keine automatischen Löschjobs. Der Plan gilt für die Render-Vorschau mit Testbuchungen. Resend und Stripe bleiben deaktiviert.

| Daten | Vorgeschlagene Frist und Beginn | Maßnahme |
|---|---|---|
| Privatkonten und zugehörige Profildaten, Favoriten und Einstellungen | 90 Tage ab letzter Nutzung | BeautyHub-Daten löschen oder anonymisieren. Zugehörige, ausschließlich für den Test angelegte Clerk-Konten prüfen und bei fehlendem weiterem Zweck löschen. |
| Testbuchungen, Notizen, Testgutscheine und simulierte Zahlungen | 30 Tage ab Testtermin bzw. ab Storno, falls storniert | Personenbezug in allen zugehörigen Tabellen entfernen. Synthetische Kennzahlen können anonymisiert erhalten bleiben. |
| Supportfälle | 90 Tage ab Abschluss | Nachrichten und personenbezogene Anhänge löschen, soweit keine dokumentierte Ausnahme gilt. |
| Interne Sicherheits- und Zugriffsprotokolle | 180 Tage ab Ereignis | Protokolldaten löschen oder Personenbezug entfernen. Fachliche Buchungs- und Supportdaten behalten ihre kürzeren Fristen. |
| Lokale verschlüsselte Datenbankexporte und vollständige Auswertungskopien | 30 Tage ab Erstellung | Datei und Kopien aus der Aufbewahrung entfernen. Nach Wiederherstellung zwischenzeitliche Löschungen vor weiterer Nutzung erneut anwenden. |
| Personenbezogene Testdaten bei Ende der Vorschau | Innerhalb von 30 Tagen nach Ende, soweit keine kürzere Frist gilt | Aktive Render-Daten, ausschließlich für die Vorschau angelegte Clerk-Konten und lokale Arbeitskopien prüfen und bereinigen. |

Render- und Clerk-Protokolle richten sich nach dem jeweils aktiven Tarif. Render nennt sieben Tage Dienstprotokolle auf Hobby. Clerk nennt einen Tag für Anwendungs- und E-Mail-Protokolle auf Hobby. Geoapify nennt in der Regel höchstens 24 Stunden für erfolgreiche API-Anfragen und beschreibt Ausnahmen im AVV. Ein Upgrade kann Render-Sicherungen hinzufügen. Deren Wiederherstellungsfenster muss nach dem Upgrade separat festgehalten werden.

Ausnahmen für gesetzliche Aufbewahrung und konkrete Ansprüche sind je Datensatzgruppe mit Anlass, Zugriffsbeschränkung und nächstem Prüftermin zu dokumentieren. Belege mit tatsächlichem Geschäftsbezug werden von simulierten Buchungen getrennt. Für jede Frist müssen Asart GmbH einen Verantwortlichen, den Startzeitpunkt und den Löschweg bestätigen. Bei fehlender belastbarer letzter Aktivität muss die Frist zunächst über eine dokumentierte manuelle Prüfung ermittelt werden. Vor Veröffentlichung einmal mit Testdaten nachweisen, dass die Löschung einschließlich verknüpfter Daten und Wiederherstellungen funktioniert.

- [DSGVO](https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX%3A32016R0679)
- [Render-Protokolle](https://render.com/docs/logging#retention-period)
- [Clerk-Protokolle](https://clerk.com/docs/guides/dashboard/logs/overview)
- [Geoapify-AVV](https://www.geoapify.com/data-processing-agreement/)
