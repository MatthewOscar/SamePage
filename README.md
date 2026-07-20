# SamePage

**Same lesson. Every kid.** SamePage helps teachers turn one classroom worksheet into a set of dignified, teacher-reviewed versions without advertising which students receive support.

Teachers keep the learning objective and own the final decision. SamePage handles the repetitive first draft: simplified language, chunked directions, reduced item counts, sentence starters, key-vocabulary support, and enlarged formatting. The final PDFs look like ordinary classroom materials and contain only a student pseudonym, the worksheet title, and the worksheet itself.

> SamePage is a Build Week prototype, not a special-education decision maker or a substitute for a teacher's professional judgment.

## Judge path

The digest-locked recorded GPT-5.6 demo is the fastest path through the complete product. It works without an AI-provider key and is always disclosed on screen.

1. Start the app and open `http://localhost:3000/class`.
2. Select **Load demo class**.
3. Select **Continue to worksheet**, then **Use sample worksheet**.
4. Select **Parse worksheet**, review the structure, and select **Continue to generate**.
5. Select **Generate 6 worksheets**. With no provider key, live generation fails transparently and offers **Use recorded demo results**. Select it explicitly; SamePage never substitutes recorded output on its own.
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
3. **Adaptation** sends the minimum generation request to the selected server-side provider, or uses the exact recorded fixture only after an explicit fallback choice.
4. **Teacher review** keeps provenance, issues, and approval state in the application UI.
5. **PDF export** creates files in the browser. The print-data adapter allow-lists only the pseudonym, title, and worksheet content before rendering.

The PDF layer supports a standard layout (12 pt with 1.25 line spacing) and an enlarged layout (16 pt with 1.5 line spacing and one question group per page). Merged packets preserve roster order and begin every student on a new page.

## Provider truth

The three execution paths have intentionally different jobs:

| Path | Role | Public production use |
| --- | --- | --- |
| Groq `openai/gpt-oss-120b` | Default live adaptation provider | Yes, when `GROQ_API_KEY` is configured |
| Recorded GPT-5.6 exact fixture | Explicit fallback after a live-provider failure; accepted only for the canonical worksheet, anonymous profiles, schema, and plan digests | Yes, when enabled, and visibly labeled |
| Codex CLI with GPT-5.6 Terra | Optional local evaluation through the same strict patch schema and validators | No; it is intentionally local-only |

### How Codex and GPT-5.6 were used

Codex was the primary implementation environment for turning the product spec into the domain schemas, closed patch engine, validator-driven retries, accessible teacher workflow, privacy-filtered PDF exporter, and automated acceptance suite. It also ran independent architecture, rules, and demo-readiness reviews. The owner kept the key product decisions explicit: Calm Classroom plus Paper & Ink, Groq as the public live provider, no real student records, teacher approval before export, and no silent fixture fallback.

GPT-5.6 Terra was used through the local Codex CLI adapter—not as a decorative chat step. It generated the five content-bearing canonical plans in [`recorded-gpt56-plans.ts`](src/domain/recorded-gpt56-plans.ts); Alex's enlarged-only result intentionally bypasses every model. Each plan went through the same strict wire schema, closed patch authorization, code-derived audit trail, readability checks, and accommodation validators used by the app. Failed first attempts were repaired from compact validator codes, and only accepted plans were recorded.

The public live runtime remains Groq-hosted GPT-OSS by owner decision. The keyless judge path is therefore labeled **Recorded GPT-5.6 demo fixture** and is never presented as a live response. Reproduce the local integration with `npm run smoke:codex`; regenerate candidate fixture output with `npm run record:codex` and `CODEX_STUDENT_IDS=student-maya` (or another canonical ID). The recording command prints reviewed candidates and never overwrites the checked-in fixture automatically.

Provider keys are server-only. Do not prefix them with `NEXT_PUBLIC_`.

## Privacy and safety

- Use pseudonyms or classroom-safe identifiers, never legal names.
- Generated content is a draft until a teacher reviews and approves it.
- Visible worksheet content excludes accommodation names, issues, approval state, workflow timestamps, modification history, audit data, and provider/model details.
- Live generation necessarily sends the worksheet and selected support context to the configured provider. Consult your school or district policy before using real student information.
- Browser storage is convenient prototype persistence, not an institutional student-record system.
- If Redis-backed abuse controls are enabled, operational rate-limit data is separate from worksheet content.

SamePage does not claim FERPA, COPPA, HIPAA, accessibility, or district-policy certification. A production deployment needs institutional review, retention controls, authentication, authorization, logging policy, vendor agreements, and a threat assessment.

## Local setup

Requirements: Node.js 22 LTS and npm. The repository includes `.nvmrc`; with nvm installed, run `nvm use` first. Node 26 currently surfaces an upstream `@react-pdf/image` `url.parse()` deprecation warning during development, but that warning is unrelated to AI requests.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

The explicit recorded-fixture demo works with the empty values from `.env.example`. For live generation, set:

```dotenv
AI_PROVIDER=groq
GROQ_API_KEY=your_server_only_key
GROQ_MODEL=openai/gpt-oss-120b
```

Optional abuse controls use `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `RATE_LIMIT_HMAC_SECRET`. Review every boolean safety switch in `.env.example` before deployment; do not silently enable custom workflows in an untrusted public environment.

### What the Redis variables do

Redis is not the application database. SamePage stores the roster and worksheet locally in the teacher's browser, and it never writes worksheet or student content to Redis. The optional Upstash database stores only short-lived counters such as “this browser used today's custom workflow” and the public live-request ceiling.

- **Local development:** leave all three Redis/HMAC values blank. Live Groq calls are allowed locally when `GROQ_API_KEY` is set.
- **Public production:** create an Upstash Redis database, copy its REST URL and REST token into the first two values, then generate `RATE_LIMIT_HMAC_SECRET` with `openssl rand -hex 32`.
- **Fail-closed behavior:** when production abuse controls are missing or unavailable, custom/live spending is blocked while the exact recorded sample remains usable.

To verify the configured Groq key and the complete strict-schema/validator contract with synthetic data:

```bash
npm run smoke:groq
```

The smoke test defaults to Priya's reduced-item profile. Use `GROQ_SMOKE_ALL=1 npm run smoke:groq` for all six, or set `GROQ_SMOKE_STUDENT_IDS` to a comma-separated set of canonical IDs for a focused check.

If the header still says live generation is unavailable, stop and restart `npm run dev` after editing `.env.local`. Confirm that `LIVE_AI_ENABLED=true`, `AI_PROVIDER=groq`, and `GROQ_API_KEY` is non-empty. Redis values are not required by the development server. The runtime badge tooltip reports the specific missing setting without exposing credentials.

## Verification

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The first four commands match CI. End-to-end tests launch the app and exercise the clean-storage, explicitly chosen recorded-demo path; Playwright browser binaries must be installed locally with `npx playwright install chromium` before running them.

The browser suite also downloads and parses real individual and merged PDFs, checks roster-order page starts, confirms Alex's enlarged pagination and exact-content invariant, scans student-facing text for prohibited audit/provider language, and runs axe on the primary class and review surfaces. The opt-in authenticated GPT-5.6 contract check is separate:

```bash
AI_PROVIDER=codex npm run smoke:codex
```

## Deployment

SamePage can be deployed anywhere that supports a Next.js Node runtime. Configure secrets in the host's server-side environment, set the live provider deliberately, and verify the recorded-fixture policy for that environment. Run `npm run check` before releasing.

No production deployment is claimed yet. Add a verified deployment URL to the [submission checklist](docs/submission-checklist.md) only after testing the hosted judge path in a fresh browser profile.

## Current limitations

- AI output can be incomplete or wrong; teacher review is mandatory.
- The support presets are intentionally limited and are not IEP/504 recommendations.
- Pseudonymous local browser data does not sync across devices or teachers.
- Pasted-text parsing cannot preserve every visual feature of an original document.
- The prototype does not provide accounts, school tenancy, collaborative review, or production-grade record retention.
- PDF pagination is designed for classroom readability; unusually long prompts may continue on another page instead of being clipped.
- Deployment, the primary Codex `/feedback` identifier, organizer clarification, and the final video remain outstanding until explicitly checked off.

## Submission and project docs

- [Submission checklist](docs/submission-checklist.md)
- [2:50 demo script](docs/demo-script.md)
- [Organizer clarification draft](docs/organizer-clarification.md)
- [Official Build Week rules](https://openai.devpost.com/rules)
- [Official Build Week FAQ](https://openai.devpost.com/details/faqs)

## License

Licensed under the [Apache License 2.0](LICENSE). Bundled font notices are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
