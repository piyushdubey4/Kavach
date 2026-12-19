# Kavach — AI Scam Shield for Indian Families

> **Scam pehchano, paisa bachao.** (*"Spot the scam, save your money."*)

Kavach is a mobile-first web application powered by the Gemini API and Firebase/Google Cloud that helps elderly parents, first-time smartphone users, and their families check suspicious SMS/WhatsApp messages, payment/bank screenshots, PDF scam notices, and scam call audio recordings in seconds—and hear clear, jargon-free explanations aloud in Hindi, English, and Indian regional languages.

---

## Explainer Deck & Slide Screenshots

📄 **Full Explainer Deck (PDF)**: [`public/assets/aistudio/Kavach___explainer_deck__1__ade7ebf1.pdf`](public/assets/aistudio/Kavach___explainer_deck__1__ade7ebf1.pdf) *(also accessible inside the app under the **Deck & PDF** tab)*

| Slide 1 — Problem & Mission | Slide 2 — Multimodal Gemini Shield | Slide 3 — Architecture & Roadmap |
| --- | --- | --- |
| ![Kavach Slide 1](public/assets/deck/slide-1.png) | ![Kavach Slide 2](public/assets/deck/slide-2.png) | ![Kavach Slide 3](public/assets/deck/slide-3.png) |

---

## Project Status: All 6 Phases Complete (Production-Ready)

- [x] **Phase 1**: Design, Architecture, Data Model & Cost Estimate
- [x] **Phase 2**: Bootstrap Google Cloud & Firebase Infrastructure (`infra/setup.sh`)
- [x] **Phase 3**: Build Locally (React + Vite + Express + Gemini + Firebase + Screenshot & PDF Multimodal Checks)
- [x] **Phase 4**: Test & Gemini Eval Suite (23/23 automated tests + 16/16 eval cases = 100%, 0 injection bypasses)
- [x] **Phase 5**: Deploy to Cloud Run (`infra/deploy.sh` + AI Studio Cloud Run service live-verified)
- [x] **Phase 6**: Operate (Zero-PII Structured Cloud Logging, Per-IP Rate Limiting & Security Headers, Cloud Monitoring Alerts in `infra/monitoring.sh`, `cloudbuild.yaml` CI/CD, and `infra/teardown.sh`)

---

## Target Architecture Summary

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (mobile-first, high-contrast elderly-friendly UI with clipboard screenshot paste, inline PDF preview, embedded Explainer Deck viewer, and 1-click downloadable Verdict PDF reports).
- **Backend API**: Node.js 22 + Express serving `/api/*` and static SPA assets on **Cloud Run** (`min-instances=0`, `max-instances=3`, `asia-south1` Mumbai) with iframe-safe HTTP security headers, per-IP sliding-window rate limiting (`30 req/min` default), and zero-PII structured JSON Cloud Logging correlated via `X-Cloud-Trace-Context`.
- **AI Engine**: Server-side `@google/genai` SDK (`ai.interactions.create`) calling:
  - `gemini-4-hydrogen` for multimodal scam analysis (SMS/WhatsApp text, bank/UPI screenshots, PDF scam notices, and call audio) with strict JSON schema output (`store: false`).
  - `gemini-3.8-flash-lite-tts` (`v1beta` `audioAi`) for natural spoken verdicts in 8 Indian languages (`hi`, `en`, `mr`, `ta`, `te`, `bn`, `gu`, `kn`).
- **Auth & Persistence**: Firebase Authentication (Google Sign-In) and Cloud Firestore (zero-PII check history, family invite codes, and human-confirmed family guardian alerts).
- **Secrets, Observability & Budget**: Secret Manager (`GEMINI_API_KEY`), least-privilege service accounts (`kavach-run-sa`, `kavach-build-sa`), Cloud Monitoring 5xx & P95 latency alert policies (`infra/monitoring.sh`), Cloud Build CI/CD (`cloudbuild.yaml`), and Cloud Billing budget alerts at 50% / 90% / 100% of the **$5/month** cap.

## Monthly Cost Estimate ($5.00 USD Hard Cap)

| Service | Usage Tier (~1,500 family checks/month) | Estimated Monthly Cost |
| --- | --- | --- |
| **Cloud Run (`asia-south1`)** | `min-instances=0`, `max-instances=3`, `1 vCPU / 512 MiB`, CPU throttled (within 2M req / 180k vCPU-s free tier) | **$0.00** |
| **Gemini API (`gemini-4-hydrogen` + `gemini-3.8-flash-lite-tts`)** | Free tier ($0.00) or Flash-class pay-as-you-go capped by per-IP `30/min` rate limiter | **$0.00 – $1.35** |
| **Cloud Firestore & Firebase Auth** | Google Sign-In (free) + <5k compact redacted JSON docs (within 50k reads/day & 1 GiB free tier) | **$0.00** |
| **Artifact Registry, Secret Manager & Cloud Storage** | 1 container repo (<0.5 GB free tier), 1 active secret version, 1-day auto-delete bucket | **$0.00 – $0.12** |
| **Cloud Logging, Monitoring & Cloud Build** | Structured JSON logs (<50 GiB free tier), 2 metric alerts ($0), <120 build-min/day free tier | **$0.00** |
| **Total Estimated Spend** | **Alert thresholds configured at $2.50 (50%), $4.50 (90%), and $5.00 (100%)** | **$0.00 – $1.47 / mo** |

## Pre-Loaded Multimodal Samples (`public/samples/`)

- **Screenshots (`PNG`)**:
  - [`public/samples/fake-upi-collect-screenshot.png`](public/samples/fake-upi-collect-screenshot.png) — OLX ₹15,000 UPI Collect "Receive Money" PIN Trap
  - [`public/samples/fake-sbi-kyc-sms-screenshot.png`](public/samples/fake-sbi-kyc-sms-screenshot.png) — Fake Bank KYC Account Freeze SMS Screenshot
  - [`public/samples/legit-metro-upi-receipt-screenshot.png`](public/samples/legit-metro-upi-receipt-screenshot.png) — Legitimate ₹40 Kochi Metro UPI Payment Receipt
- **PDF Notices (`PDF`)**:
  - [`public/samples/fake-digital-arrest-notice.pdf`](public/samples/fake-digital-arrest-notice.pdf) — Fake CBI / Supreme Court "Digital Arrest" Warrant PDF
  - [`public/samples/legit-electricity-bill-receipt.pdf`](public/samples/legit-electricity-bill-receipt.pdf) — Legitimate BESCOM Monthly Electricity Bill Receipt PDF

## Local Setup & Testing

1. Configure `.env` from `.env.example` (`GEMINI_API_KEY`).
2. Install dependencies and start the app:
   ```bash
   npm install
   npm run dev
   ```
3. Run automated tests, Firestore security rules lint, and the live 16-case multilingual Gemini evaluation suite:
   ```bash
   npm test
   npm run eval
   ```

## Google Cloud Deployment & Operations (`infra/` & `cloudbuild.yaml`)

1. **Bootstrap GCP & Billing Guardrails (Phase 2)**:
   ```bash
   export PROJECT_ID="geminisprint26del-4710"
   export REGION="asia-south1"
   bash infra/setup.sh
   ```
2. **Deploy & Live-Verify on Cloud Run (Phase 5)**:
   ```bash
   bash infra/deploy.sh
   ```
   *(Remember to add your deployed Cloud Run hostname under **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In popups succeed on custom/external URLs.)*
3. **Configure Monitoring Alerts & CI/CD (Phase 6)**:
   ```bash
   export ALERT_EMAIL="your-email@example.com" # optional email notification channel
   bash infra/monitoring.sh

   # Trigger automated CI/CD pipeline via Cloud Build:
   gcloud builds submit --config=cloudbuild.yaml \
     --project="${PROJECT_ID}" \
     --region="${REGION}" \
     --service-account="projects/${PROJECT_ID}/serviceAccounts/kavach-build-sa@${PROJECT_ID}.iam.gserviceaccount.com"
   ```
4. **Safe Infrastructure Teardown**:
   ```bash
   CONFIRM_TEARDOWN=yes PROJECT_ID="${PROJECT_ID}" REGION="${REGION}" bash infra/teardown.sh
   ```

## Demo Walkthrough

1. Open Kavach and pick a language (Hindi, English, Marathi, Tamil, Telugu, Bengali, Gujarati, or Kannada).
2. Choose **Message**, **Screenshot** (upload or press `Ctrl+V` to paste), **PDF Notice**, or **Call Audio**—or open **Sample Scams** to test pre-loaded screenshots, PDF notices, and messages in one tap.
3. View the color-coded verdict (`Scam` / `Suspicious` / `Looks safe`), red flags, and next steps (`1930` / `cybercrime.gov.in`).
4. Tap **Listen** to hear the explanation aloud, or tap **Download PDF** to save/share a clean PDF safety report.
5. Open **Deck & PDF** in the top navigation bar to view the Kavach Explainer Deck slides and embedded PDF.
6. Sign in with Google to save check history and send a human-confirmed alert to a linked Family Guardian.
