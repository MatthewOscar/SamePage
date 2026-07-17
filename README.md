# SamePage

**Same lesson. Every kid.** SamePage helps teachers turn one classroom worksheet into a set of dignified, teacher-reviewed versions without advertising which students receive support.

Teachers keep the learning objective and own the final decision. SamePage handles the repetitive first draft: simplified language, chunked directions, reduced item counts, sentence starters, key-vocabulary support, and enlarged formatting. The final PDFs look like ordinary classroom materials and contain only a student pseudonym, the worksheet title, and the worksheet itself.

> SamePage is a Build Week prototype, not a special-education decision maker or a substitute for a teacher's professional judgment.

## Judge path

The deterministic demo is the fastest path through the complete product. It works without an AI-provider key.

1. Start the app and open `http://localhost:3000/class`.
2. Select **Load demo class**.
3. Select **Continue to worksheet**, then **Use sample worksheet**.
4. Select **Parse worksheet**, review the structure, and select **Continue to generate**.
5. Select **Generate 6 worksheets**. The app labels the recorded fixture so it cannot be mistaken for a live model response.
6. Select **Review & approve**, inspect the student versions, and select **Approve all ready**.
7. Select **Download all 6** (or the current **Download approved (n)** action) for the print packet.

For a narrated 2:50 walkthrough, use [the demo script](docs/demo-script.md). The submission video is still pending; no video URL is claimed in this repository.

## Why SamePage

Differentiation often creates two bad choices: spend scarce planning time rebuilding the same material several times, or hand a student a worksheet that visibly marks them as different. SamePage aims for a third option:

- one source worksheet and one roster-level workflow;
- constrained supports tied to teacher-selected student needs;
- a side-by-side approval step before anything is printable;
- individual PDFs or one roster-ordered packet;
- privacy-conscious print output with no accommodation, provider, or audit labels.

## Architecture

SamePage is a Next.js 16 / React 19 application with a deliberately narrow data flow:

1. **Class setup** stores pseudonymous student profiles in the browser.
2. **Worksheet intake** parses pasted text or loads the explicit sample fixture into structured blocks.
3. **Adaptation** sends the minimum generation request to the selected server-side provider, or uses the recorded fixture when that path is chosen.
4. **Teacher review** keeps provenance, issues, and approval state in the application UI.
5. **PDF export** creates files in the browser. The print-data adapter allow-lists only the pseudonym, title, and worksheet content before rendering.

The PDF layer supports a standard layout (12 pt with 1.25 line spacing) and an enlarged layout (16 pt with 1.5 line spacing and one question group per page). Merged packets preserve roster order and begin every student on a new page.

## Provider truth

The three execution paths have intentionally different jobs:

| Path | Role | Public production use |
| --- | --- | --- |
| Groq `openai/gpt-oss-120b` | Default live adaptation provider | Yes, when `GROQ_API_KEY` is configured |
| Recorded exact fixture | Deterministic judging and offline fallback; returned verbatim rather than model-generated at runtime | Yes, when enabled, and visibly labeled |
| Codex CLI with GPT-5.6 | Optional local experimentation and implementation support | No; it is not exposed as a public hosted provider |

Codex assisted with repository implementation and verification. GPT-5.6 is an optional local Codex workflow, while Groq-hosted GPT-OSS is the public live-generation default. A configured OpenAI development provider may be supported by the server, but it is not the default public path.

Provider keys are server-only. Do not prefix them with `NEXT_PUBLIC_`.

## Privacy and safety

- Use pseudonyms or classroom-safe identifiers, never legal names.
- Generated content is a draft until a teacher reviews and approves it.
- Printed files exclude accommodation names, issues, approval state, timestamps, modification history, audit data, and provider/model details.
- Live generation necessarily sends the worksheet and selected support context to the configured provider. Consult your school or district policy before using real student information.
- Browser storage is convenient prototype persistence, not an institutional student-record system.
- If Redis-backed abuse controls are enabled, operational rate-limit data is separate from worksheet content.

SamePage does not claim FERPA, COPPA, HIPAA, accessibility, or district-policy certification. A production deployment needs institutional review, retention controls, authentication, authorization, logging policy, vendor agreements, and a threat assessment.

## Local setup

Requirements: Node.js 22 or newer and npm.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

The recorded demo works with the empty values from `.env.example`. For live generation, set:

```dotenv
AI_PROVIDER=groq
GROQ_API_KEY=your_server_only_key
GROQ_MODEL=openai/gpt-oss-120b
```

Optional abuse controls use `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `RATE_LIMIT_HMAC_SECRET`. Review every boolean safety switch in `.env.example` before deployment; do not silently enable custom workflows in an untrusted public environment.

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The first four commands match CI. End-to-end tests launch the app and exercise the clean-storage recorded-demo path; Playwright browser binaries must be installed locally with `npx playwright install chromium` before running them.

## Deployment

SamePage can be deployed anywhere that supports a Next.js Node runtime. Configure secrets in the host's server-side environment, set the live provider deliberately, and verify the recorded-fixture policy for that environment. Run `npm run check` before releasing.

No production deployment is claimed yet. Add a verified deployment URL to the [submission checklist](docs/submission-checklist.md) only after testing the hosted judge path in a fresh browser profile.

## Current limitations

- AI output can be incomplete or wrong; teacher review is mandatory.
- The support presets are intentionally limited and are not IEP/504 recommendations.
- Pseudonymous local browser data does not sync across devices or teachers.
- Pasted-text parsing cannot preserve every visual feature of an original document.
- The prototype does not provide accounts, school tenancy, collaborative review, or production-grade record retention.
- PDF pagination is designed for classroom readability, but unusually long prompts may continue to another page.
- Deployment, submission clarification, and the final video remain outstanding until explicitly checked off.

## Submission and project docs

- [Submission checklist](docs/submission-checklist.md)
- [2:50 demo script](docs/demo-script.md)

## License

Licensed under the [Apache License 2.0](LICENSE).
