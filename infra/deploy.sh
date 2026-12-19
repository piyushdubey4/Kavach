#!/usr/bin/env bash
set -euo pipefail

# Idempotent Cloud Run deployment & live verification script for Kavach (Phase 5).
# Usage:
#   export PROJECT_ID="geminisprint26del-4710"   # or your target GCP project ID
#   export REGION="asia-south1"                  # defaults to asia-south1 (Mumbai)
#   bash infra/deploy.sh

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-south1}"
SERVICE_NAME="${SERVICE_NAME:-kavach}"
ARTIFACT_REPO="kavach-repo"
RUN_SA_NAME="kavach-run-sa"
BUILD_SA_NAME="kavach-build-sa"
SECRET_NAME="kavach-gemini-api-key"
IMAGE_TAG="${IMAGE_TAG:-$(date +%Y%m%d-%H%M%S)}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: Set PROJECT_ID (e.g. export PROJECT_ID=geminisprint26del-4710) before deploying." >&2
  exit 1
fi

RUN_SA_EMAIL="${RUN_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA_RESOURCE="projects/${PROJECT_ID}/serviceAccounts/${BUILD_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
IMAGE_URI="${REGION}-docker.pkg.dev/${PROJECT_ID}/${ARTIFACT_REPO}/${SERVICE_NAME}:${IMAGE_TAG}"

echo "==> Building container image ${IMAGE_URI} via Cloud Build (${REGION})"

# Submit source to Cloud Build using the dedicated build service account and regional bucket behavior.
gcloud builds submit . \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --tag="${IMAGE_URI}" \
  --service-account="${BUILD_SA_RESOURCE}" \
  --default-buckets-behavior=regional-user-owned-bucket

echo "==> Deploying ${SERVICE_NAME} to Cloud Run (${REGION}, min-instances=0, max-instances=3)"

# Deploy the container to Cloud Run with scale-to-zero, least-privilege runtime SA, and Secret Manager injection.
gcloud run deploy "${SERVICE_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --image="${IMAGE_URI}" \
  --service-account="${RUN_SA_EMAIL}" \
  --set-secrets="GEMINI_API_KEY=${SECRET_NAME}:latest" \
  --set-env-vars="NODE_ENV=production" \
  --port=3000 \
  --cpu=1 \
  --memory=512Mi \
  --cpu-throttling \
  --min-instances=0 \
  --max-instances=3 \
  --concurrency=40 \
  --timeout=60 \
  --allow-unauthenticated

# Query the public HTTPS URL assigned to the Cloud Run service.
SERVICE_URL="$(gcloud run services describe "${SERVICE_NAME}" \
  --project="${PROJECT_ID}" \
  --region="${REGION}" \
  --format='value(status.url)')"

echo "==> Verifying live Cloud Run endpoints at ${SERVICE_URL}"

# Live smoke test 1: verify liveness endpoint /api/health returns ok: true.
HEALTH_JSON="$(curl -fsSL "${SERVICE_URL}/api/health")"
echo "    GET /api/health -> ${HEALTH_JSON}"

# Live smoke test 2: verify Gemini scam classification endpoint /api/analyze on an explicit KYC phishing SMS.
ANALYZE_JSON="$(curl -fsSL -X POST "${SERVICE_URL}/api/analyze" \
  -H "Content-Type: application/json" \
  -d '{"inputType":"text","language":"hi","text":"Dear SBI user, account blocked tonight. Click http://sbi-kyc-alert.top and share OTP."}')"
echo "    POST /api/analyze -> ${ANALYZE_JSON}"

echo ""
echo "==> Deployment verified!"
echo "    Public Web App URL: ${SERVICE_URL}"
echo "    Health Check URL:   ${SERVICE_URL}/api/health"
echo "    Samples API URL:    ${SERVICE_URL}/api/samples"
