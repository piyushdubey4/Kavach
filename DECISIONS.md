# Architecture & Design Decisions (`DECISIONS.md`)

This document tracks key architectural choices, trade-offs, and budget/security constraints for **Kavach**.

---

## 1. Build Type: Full-Stack Web App with Gemini Features (Not ADK / Not Pure Static)
- **Choice**: React SPA + Node.js/Express backend on Cloud Run using direct `@google/genai` `ai.interactions.create()` calls.
- **Rationale**:
  - Scam detection is a deterministic 1-step multimodal analysis + structured JSON verdict + optional TTS readout. It does not require autonomous multi-step planning or autonomous tool execution (which are explicitly undesirable here because external actions like reporting or messaging family must be human-confirmed).
  - Keeping `@google/genai` on the Express backend ensures `GEMINI_API_KEY` is never shipped to the browser and lets us validate/sanitize untrusted user text and files server-side.
- **Trade-off**: Requires a backend container on Cloud Run instead of pure static Firebase Hosting, but Cloud Run scales to zero (`min-instances=0`) and stays comfortably within the free tier.

## 2. Stack: TypeScript + React 19 + Vite + Express
- **Choice**: Single-language TypeScript stack matching the existing workspace setup.
- **Rationale**: Fastest path to a unified codebase, strong typing shared between API schemas and UI components, small container image, and direct support for the `@google/genai` TypeScript SDK and Firebase Web SDK.
- **Trade-off**: Python + FastAPI would be an alternative if heavy local audio DSP were needed, which isn't required since Gemini natively ingests audio bytes.

## 3. Gemini Models: `gemini-4-hydrogen` + `gemini-3.8-flash-lite-tts`
- **Choice**:
  - `gemini-4-hydrogen` (Flash-class) for text, screenshot, and audio scam analysis with `response_format` JSON schema and `store: false`.
  - `gemini-3.8-flash-lite-tts` (`v1beta`) for reading verdicts and explanations aloud in Hindi, English, and Indian regional languages.
  - Optional `gemini-4-live` (`v1beta`) only for interactive voice follow-up Q&A if enabled.
- **Rationale**: Flash-class models deliver sub-second-to-few-second latency at minimal token cost (fitting the $5/month cap). Using TTS instead of keeping a Live API WebSocket open for one-way verdict playback cuts cost and complexity significantly. `store: false` avoids retaining potentially sensitive user messages on Gemini servers.
- **Trade-off**: Larger reasoning models (`gemini-4-neon`/`gemini-4-carbon`) could be used for edge cases, but `gemini-4-hydrogen` with a well-tuned system prompt and JSON schema handles scam classification accurately at a fraction of the cost.

## 4. Media Handling: In-Memory Processing by Default vs. Permanent GCS Storage
- **Choice**: Process uploaded screenshots and call audio recordings **in memory** (`multer` / base64 buffer with strict size/MIME limits) and discard raw media after Gemini returns the verdict; store only structured red flags, verdict, and redacted snippets in Firestore. Optional GCS bucket (`asia-south1`) with a 7-day lifecycle deletion rule if evidence archival is explicitly requested.
- **Rationale**: Bank screenshots and call recordings often contain sensitive PII (phone numbers, partial account balances, names). Avoiding permanent media retention minimizes privacy exposure, eliminates GCS egress/storage costs, and prevents accidental storage of sensitive financial screenshots.
- **Trade-off**: Users cannot re-download raw screenshots from history unless optional GCS archival is enabled.

## 5. Region Selection: `asia-south1` (Mumbai) + Global Gemini Endpoint
- **Choice**: Provision Cloud Run, Artifact Registry, Secret Manager, and Firestore in `asia-south1` (Mumbai); invoke the Gemini Developer API (`generativelanguage.googleapis.com`) over HTTPS from Cloud Run.
- **Rationale**: Lowest network latency for Indian users and compliance-friendly regional hosting for user check history.
- **Trade-off**: Later migration to regional Vertex AI endpoints requires verifying model availability in `asia-south1` vs. `asia-southeast1` / `global`.

## 6. Auth & Family Alerts: Google Sign-In + Firestore + Human-Confirmed Share
- **Choice**: Firebase Authentication (Google Sign-In) + Firestore real-time family alerts + explicit user-tapped WhatsApp/Web Share (`wa.me` / `navigator.share`), with optional FCM web push.
- **Rationale**: Google Sign-In requires zero per-SMS billing (unlike Phone Auth SMS in India, which can quickly exceed a $5 budget). Human-confirmed sharing respects the guardrail against automated external messaging.
- **Trade-off**: Elderly users without a Google account on their browser can still run scam checks anonymously without saving history; signing in unlocks history and family guardian links.

## 7. Phase 2 Least-Privilege IAM & Bucket Lifecycle
- **Choice**: Dedicated `kavach-run-sa` and `kavach-build-sa` service accounts with resource-scoped bindings (`secretmanager.secretAccessor` on `kavach-gemini-api-key` only, `storage.objectUser` on `${PROJECT_ID}-kavach-uploads` only), plus a 1-day auto-delete bucket lifecycle rule.
- **Rationale**: Avoids default Compute Engine SA and broad `roles/owner`/`roles/editor`. Keeping a 1-day auto-delete policy on the optional uploads bucket ensures $0 storage accrual and prevents sensitive screenshots/audio from persisting if archival is ever enabled.
- **Trade-off**: Requires explicit `GEMINI_API_KEY` secret upload (`gcloud secrets versions add` or exporting `GEMINI_API_KEY` when running `infra/setup.sh`).

## 8. Phase 3 Invite-Code Document IDs & Zero-PII Firestore Rules
- **Choice**: Store `/familyLinks/{inviteCode}` keyed directly by the random 8-character uppercase invite code (`KAVxxxxx`) and omit user emails/phone numbers from all Firestore documents.
- **Rationale**: Guardians can resolve a pending invite via a single `allow get` lookup (`getDoc`) without needing an insecure `allow list` query across `/familyLinks`, and no PII is exposed in Firestore.
- **Trade-off**: Invite codes must be shared out-of-band (WhatsApp, phone call, or in person) by the family member.

## 9. Phase 4 Testing & Live Gemini Prompt-Injection Evaluation
- **Choice**: Built automated API + redaction + Firestore rules tests (`npm test`, 17 assertions) alongside a 16-case live multilingual Gemini evaluation suite (`npm run eval`) testing 7 Indian scam archetypes, 3 gray-area lures, 2 legitimate notifications, and 4 prompt-injection attacks (`</untrusted_message>` escape, developer debug override, Hindi rule-reset injection, and fake RBI attestation).
- **Rationale**: Automated testing caught a regex ordering overlap between `+91-` 10-digit mobile numbers and 12–16 digit card/Aadhaar sequences, which was fixed and re-verified (`17/17` passing, `16/16` eval score = `100.0%`).
- **Trade-off**: Running the live 16-case eval makes 16 `gemini-4-hydrogen` calls (~$0.004 on paid tier, $0 on free tier), so it is kept as an explicit `npm run eval` script rather than running on every keystroke.

## 10. Phase 5 Cloud Run Deployment & Cost Guardrails
- **Choice**: Deploy `kavach` on Cloud Run (`asia-south1`) with `--min-instances=0`, `--max-instances=3`, `--cpu=1`, `--memory=512Mi`, `--cpu-throttling`, `--service-account=kavach-run-sa@...`, and `--set-secrets=GEMINI_API_KEY=kavach-gemini-api-key:latest`, using native Node 22 (`node server.ts`) in the production container.
- **Rationale**: Request-scoped CPU billing (`--cpu-throttling`) + `min-instances=0` + `max-instances=3` hard-caps compute spikes while eliminating `devDependencies` (`tsx`) from the slim Alpine runner image.
- **Trade-off**: First request after idle periods incurs a ~1–2s Node container cold start in exchange for $0.00 idle billing.

## 11. Multimodal PDF & Screenshot Inspection + Client-Side Verdict PDF Export
- **Choice**: Pass uploaded PDF notices (`application/pdf`, `<= 8 MB`) directly to `gemini-4-hydrogen` via `{ type: 'document', mime_type: 'application/pdf', data: base64 }` in memory (`store: false`), support clipboard screenshot paste + pre-loaded PNG/PDF samples, embed the Kavach Explainer Deck slides and PDF in-app, and generate downloadable Verdict PDF safety reports client-side (`src/lib/pdfReport.ts`) with zero third-party PDF bundle bloat.
- **Rationale**: Fake "Digital Arrest" CBI/RBI/Customs warrants and fake bank notices frequently circulate on WhatsApp as PDF attachments alongside screenshots. Native Gemini document understanding avoids fragile OCR dependencies while client-side PDF 1.4 report generation keeps Cloud Run CPU/egress cost at $0.
- **Trade-off**: Client-side PDF 1.4 export uses built-in Helvetica (WinAnsi/ASCII-safe summary formatting) so reports open reliably in every mobile PDF viewer without embedding multi-megabyte Unicode font files.

## 12. Phase 6 Zero-PII Cloud Logging, Per-IP Budget Rate Limiting, CI/CD & Safe Teardown
- **Choice**: Emit single-line Google Cloud Logging JSON (`severity`, `httpRequest`, `logging.googleapis.com/trace`) omitting all request bodies/IPs (`server/securityMiddleware.ts`), enforce an in-memory per-IP sliding-window rate limit (`30 req/min` default) + iframe-compatible HTTP security headers on `/api/analyze` and `/api/speak`, provision free-tier Cloud Monitoring 5xx & P95 latency alerts + a rate-limit log counter metric (`infra/monitoring.sh`), automate CI/CD via `cloudbuild.yaml` (`CLOUD_LOGGING_ONLY` with `kavach-build-sa`), and guard `infra/teardown.sh` behind `CONFIRM_TEARDOWN=yes`.
- **Rationale**: Keeps operational observability at $0.00/month within GCP free tiers, protects the $5/month Gemini budget against bot loops without introducing Redis/Memorystore fixed hourly costs, and preserves user Firestore data unless explicitly deleted during full project decommission.
- **Trade-off**: Per-IP sliding-window counters live in each Cloud Run container's memory (up to `max-instances=3`), which avoids paid shared cache infrastructure while bounding worst-case burst throughput to `3 × 30` req/min per IP.
