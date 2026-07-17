# SamePage submission checklist

This document is intentionally evidence-based. Check an item only after the linked artifact or public surface has been verified. A repository implementation is not evidence that deployment, video recording, or organizer clarification is complete.

## Product readiness

- [ ] Run the complete clean-storage demo in Chromium.
- [ ] Confirm the sample path works with no provider keys.
- [ ] Confirm the UI clearly labels the recorded exact fixture.
- [ ] Generate all six student versions and inspect every review state.
- [ ] Approve the ready versions and download one individual PDF.
- [ ] Download the merged packet; confirm roster order and a new first page for each student.
- [ ] Inspect standard output for 12 pt type and 1.25 line spacing.
- [ ] Inspect enlarged output for 16 pt type, 1.5 line spacing, and one question group per page.
- [ ] Search extracted PDF text for accommodation, audit, provider/model, status, and modification labels.
- [ ] Confirm only pseudonym, title, and worksheet content appear in print output.
- [ ] Verify keyboard navigation, visible focus, and axe results on the judge path.

## Engineering evidence

- [ ] `npm ci`
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run build`
- [ ] `npx playwright install chromium` and `npm run test:e2e`
- [ ] Confirm GitHub Actions passes on the submitted commit.
- [ ] Review `.env.example`; verify no real secret or student record is committed.
- [ ] Verify public production uses Groq GPT-OSS for live generation.
- [ ] Verify Codex CLI / GPT-5.6 remains local-only.
- [ ] Verify recorded output is the exact fixture and is never described as a live model result.

## Hosted judge path

- [ ] Create a production deployment.
- [ ] Add the deployment URL here: **Pending**.
- [ ] Test the hosted path in a new private/incognito window.
- [ ] Test the live-provider error state with a missing or invalid key.
- [ ] Recheck mobile and desktop layouts on the deployed build.
- [ ] Confirm rate limiting and custom-workflow policy for the public environment.

## Video

- [ ] Record the walkthrough using [demo-script.md](demo-script.md).
- [ ] Keep the finished cut within the event's stated time limit.
- [ ] Verify captions, legible zoom, cursor visibility, and audible narration.
- [ ] Show the recorded-fixture label rather than implying a live call.
- [ ] Upload the final video.
- [ ] Add the public video URL here: **Pending**.
- [ ] Watch the uploaded version from a signed-out browser.

## Submission form

- [ ] Confirm the current official rules, judging criteria, deadline, and required fields.
- [ ] Obtain organizer clarification for any ambiguous AI-provider or recorded-demo requirement. **Not yet claimed complete.**
- [ ] Add repository URL.
- [ ] Add verified deployment URL.
- [ ] Add verified video URL.
- [ ] Add concise provider disclosure: Groq GPT-OSS is the public live default; the demo fixture is recorded and exact; Codex CLI GPT-5.6 is optional and local-only.
- [ ] Add privacy disclosure: use pseudonyms; teacher approval is required; printed PDFs omit support and audit metadata.
- [ ] Verify license and attribution requirements.
- [ ] Submit before the deadline and retain the confirmation receipt.
