# BeautyHub to-do list

## Render preview

- [ ] Preserve the preview database before the dashboard's stated expiry date, 27 December 2026. A local encrypted export and an isolated restore can preserve the preview records. If the preview should stay online through expiry, confirm a database retention or migration decision separately.
- [ ] Confirm the actual error from the reported preview booking failure before attributing it to the known Clerk terms configuration.

## Phase 7

- [ ] Obtain and publish the approved BeautyHub customer AGB (Terms of Service). Record the URL here when available.
  - German preview draft: `artifacts/beautyhub/public/agb-preview-v0-1.html`. Before linking it in Clerk, publish the separate approved privacy notice, and review the booking, withdrawal, cancellation and marketplace disclosures. The approved URL is still pending.
  - Enter the published URL in Clerk Development under User & authentication → Legal, together with the approved privacy-policy URL. Enable explicit acceptance.
  - Rerun German and English private registration through first booking once Clerk captures acceptance. Also verify the recovery path for an existing Clerk identity without an acceptance record.
- [ ] Verify restoration on Render using an isolated test database. This is separate from local acceptance.
- [x] Implement and locally verify the read-only company trial preview. [Test report](TEST_REPORT.md)
- [x] Implement company evidence review and test the one-trial rule locally. [Test report](TEST_REPORT.md)
- [ ] Review historical company evidence before enabling trial enforcement outside isolated tests. Confirm any changed or conflicting identifiers manually. [Phase 7 plan](PHASE_7_TRIAL_DUPLICATES.md)

Privacy notice draft for the preview: artifacts/beautyhub/public/datenschutz-preview-v0-1.html. Operator and contact details are supplied. Confirm active vendors, transfers and retention before publishing the approved version.

## Freigegebene Vorgaben für die Abo-Abrechnung

- Individueller monatlicher Abrechnungstag je Betrieb.
- Sieben Tage Vorabfrist für die erste SEPA-Abbuchung. Bei der Umsetzung die Frist auf die tatsächliche Vorabinformation beziehen und die vereinbarte Frist bei der Vertragsgestaltung berücksichtigen.
