# Vorlage für Bookity-Abo-Rechnungen

Entwurf zur Freigabe durch Asart GmbH. Die im Dashboard verfügbaren Sandbox-PDFs sind als Testrechnungen gekennzeichnet.

| Angabe | Vorlage |
| --- | --- |
| Rechnungsaussteller | Asart GmbH, Schwanhildenstr. 36, 45141 Essen, Deutschland |
| Steuernummer oder USt-IdNr. | Vor Freigabe ergänzen |
| Rechnungsempfänger | Vollständige Firma oder bürgerlicher Name, Rechnungsanschrift |
| Rechnungsnummer, Datum | Freigegebener Nummernkreis und Ausstellungsdatum |
| Position | Bookity-Abo, Tarif, Menge 1, Rechnungswährung EUR |
| Leistungszeitraum | Beginn und Ende aus der bestätigten Abrechnung |
| Beträge | Nettobetrag, Steuersatz, Steuerbetrag, Bruttobetrag oder zutreffender Steuerhinweis |
| Zahlungsstatus | Zahlungseingang, bezahlter und gegebenenfalls offener Betrag |

Vor produktiver Freigabe bitte Steuerkennung, Steuerbehandlung, Preisbasis netto oder brutto, Nummernkreis und Absender für Rechnungen bestätigen. Neue E-Rechnungen sollen als ZUGFeRD EN 16931 erstellt, fachlich und technisch validiert, im strukturierten Original archiviert und an die bestätigte Rechnungsadresse gesendet werden. Vorhandene Test-PDFs bleiben im Archiv verfügbar.

## Lokaler ZUGFeRD-Test

Im nativen lokalen Lauf zuerst das Validierungsregelwerk mit `pnpm --filter @workspace/api-server exec einvoice-setup-facturx` bereitstellen. Für den isolierten Integrationslauf `BOOKITY_QA_ZUGFERD=1` vor `pnpm test` setzen. Der Test startet mit synthetischen Konten, simulierter Stripe-Zahlung und einem lokalen Mail-Mitschnitt.

Für die native lokale App werden `BEAUTYHUB_ZUGFERD_TEST_INVOICES=1`, `BEAUTYHUB_BOOKING_EMAIL_MODE=capture`, eine Loopback-Adresse in `BEAUTYHUB_BOOKING_EMAIL_APP_URL` und ein lokaler `BEAUTYHUB_BOOKING_EMAIL_CAPTURE_DIR` benötigt. Setze zusätzlich `BEAUTYHUB_ZUGFERD_TEST_CONFIG_PATH=config/zugferd.test.json` und starte die native App vom Projektordner. Die separate Datei enthält eine fiktive Ausstelleridentität, eine reservierte .invalid-Adresse und einen zu Prüfzwecken gewählten Steuersatz von 7 % auf den Bruttobetrag. Der Testlauf verlangt eine strukturierte deutsche Empfängeradresse. Die Rechnungsnummer kommt weiterhin aus dem lokalen TEST-Nummernkreis der Datenbank. Die Adresse aus der Datei wird für den Rechnungskontakt verwendet, und der Mail-Mitschnitt erzeugt keine tatsächliche Absender-Mail. Nicht validierbare Dokumente gehen in die Prüfung. Produktionsfreigabe und Container-Einrichtung dieser optionalen Testfunktion sind separat.

## Bestätigte Asart-Angaben lokal hinterlegen

Die Eingabedatei ist `config/zugferd.local.json` im Projektordner. Asart GmbH und die bekannte Essener Anschrift sind vorausgefüllt. Die Datei ist in Git ignoriert. Für einen neuen Checkout kann sie aus `config/zugferd.example.json` kopiert werden.

| Abschnitt | Eintragen |
| --- | --- |
| `seller` | `vatId` oder `taxNumber` sowie `registerCourt` und `registerNumber`. Die vorhandene Anschrift bei Bedarf korrigieren. |
| `tax` | `priceBasis` als `net` oder `gross`. `domesticTreatment` als `standard`, `exempt` oder `out-of-scope` nach fachlicher Bestätigung. Bei `standard` den Satz als Zahl in `domesticRatePercent` eintragen. Andernfalls den Satz auf `null` setzen und den bestätigten Hinweis in `domesticTaxNote` eintragen. |
| `tax.customerMarkets` | `de-only` für den Start nur mit deutschen Geschäftskunden. `international-review` vermerkt den zusätzlichen Klärungsbedarf für internationale Fälle. |
| `numbering` | Rechnungspräfix in `prefix` und die nächste freie laufende Nummer als Zahl in `nextNumber`. |
| `email` | Absenderadresse in `fromAddress`. `replyToAddress` ist optional. |

Vom Projektordner aus prüft der folgende Befehl Form und Vollständigkeit. Er zeigt nur Feldnamen bei Fehlern und prüft keine Steuerdaten bei externen Diensten.

```powershell
node artifacts/api-server/src/services/zugferd-settings.ts
```

Der lokale Rechnungslauf liest ausschließlich die als Sandbox gekennzeichnete Testdatei ein. Die Asart-Eingabedatei dient weiterhin nur der Vorbereitung. Der Prüfbefehl aktiviert keinen Rechnungsnummernkreis, verändert keine Rechnung und versendet keine E-Mail. Die Sandbox verwendet weiterhin synthetische Rechnungsdaten. Produktive Verwendung und Versand werden gesondert freigegeben.

## Konfigurierter Nummernkreis

Der Rechnungslauf übernimmt Ausstellername, strukturierte Anschrift, Steuerkennung, Registerdaten und Rechnungskontakt aus der geprüften Konfiguration. Aktuell führt nur die Datei `config/zugferd.test.json` zu einer Ausgabe. Sie verwendet den eigenen Testpräfix `TEST-ZF-` und startet bei 4101. Die bestätigten Asart-Angaben bleiben in `config/zugferd.local.json` und werden im laufenden System erst nach einer gesonderten Freigabe eingebunden.

`numbering.nextNumber` ist beim ersten Beleg der Startwert. Danach verwendet die Datenbank pro Präfix mindestens den nächsten noch freien Wert oberhalb der zuletzt vergebenen Nummer. Eine später niedrigere Einstellung setzt den Zähler nicht zurück. Die bei Ausstellung vergebene Nummer steht im XML und bleibt mit dem archivierten PDF, dem Download-Dateinamen und dem Mailanhang verbunden. Bisherige Rechnungen behalten ihre bisherigen Nummern.

Der geprüfte Rechnungspfad unterstützt inländische Bruttoabrechnung mit einem konfigurierten positiven Steuersatz. Nettoabrechnung, Steuerbefreiungen und grenzüberschreitende Fälle benötigen vor einer Freigabe eigene bestätigte Abrechnungsregeln. Die Rechnungs-E-Mail aus der Konfiguration erscheint als Dokumentkontakt. Die echte Absenderkonfiguration des Versanddienstes bleibt ein separater Freigabeschritt.
