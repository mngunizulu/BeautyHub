# BeautyHub to-do list

## Phase 7

- [ ] Obtain and publish the approved BeautyHub customer AGB (Terms of Service). Record the URL here when available.
  - Approved customer AGB URL: pending.
  - Enter the published URL in Clerk Development under User & authentication → Legal, together with the approved privacy-policy URL. Enable explicit acceptance.
  - Rerun the German and English private-registration browser tests after both URLs and the consent checkbox are configured.
- [ ] Verify restoration on Render using an isolated test database. This is separate from local acceptance.
- [x] Implement and locally verify the read-only company trial preview. [Test report](TEST_REPORT.md)
- [x] Implement company evidence review and test the one-trial rule locally. [Test report](TEST_REPORT.md)
- [ ] Review historical company evidence before enabling trial enforcement outside isolated tests. Confirm any changed or conflicting identifiers manually. [Phase 7 plan](PHASE_7_TRIAL_DUPLICATES.md)
