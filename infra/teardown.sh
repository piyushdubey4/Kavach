#!/usr/bin/env bash
set -euo pipefail

# Safe, idempotent infrastructure teardown script for Kavach (Phase 6 — Operate).
# Usage:
#   export PROJECT_ID="geminisprint26del-4710"
#   export REGION="asia-south1"
#   export CONFIRM_TEARDOWN="yes"
#   bash infra/teardown.sh

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-south1}"
SERVICE_NAME="${SERVICE_NAME:-kavach}"
ARTIFACT_REPO="kavach-repo"
RUN_SA_NAME="kavach-run-sa"
BUILD_SA_NAME="kavach-build-sa"
SECRET_NAME="kavach-gemini-api-key"
RATE_LIMIT_METRIC="kavach_rate_limit_hits"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: Set PROJECT_ID before running teardown." >&2
  exit 1
fi

if [[ "${CONFIRM_TEARDOWN:-}" != "yes" ]]; then
  echo "Refusing to delete resources without explicit confirmation." >&2
  echo "Run with: CONFIRM_TEARDOWN=yes PROJECT_ID=${PROJECT_ID} bash infra/teardown.sh" >&2
  exit 1
fi

BUCKET_NAME="${PROJECT_ID}-kavach-uploads"
RUN_SA_EMAIL="${RUN_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA_EMAIL="${BUILD_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

echo "==> Tearing down Kavach resources in project '${PROJECT_ID}' (${REGION})"

# Find any Cloud Monitoring alert policies created for Kavach so they can be removed cleanly.
POLICY_NAMES="$(gcloud monitoring policies list \
  --project="${PROJECT_ID}" \
  --filter='displayName:"Kavach Cloud Run"' \
  --format='value(name)' 2>/dev/null || true)"

for POLICY in ${POLICY_NAMES}; do
  # Delete the matched Kavach Cloud Monitoring alert policy.
  gcloud monitoring policies delete "${POLICY}" --project="${PROJECT_ID}" --quiet
done

# Check if the custom rate-limit log metric exists before deleting it.
if gcloud logging metrics describe "${RATE_LIMIT_METRIC}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Delete the custom Cloud Logging counter metric.
  gcloud logging metrics delete "${RATE_LIMIT_METRIC}" --project="${PROJECT_ID}" --quiet
fi

# Check if the Cloud Run service exists in the target region before deleting it.
if gcloud run services describe "${SERVICE_NAME}" --region="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Delete the Cloud Run service so no endpoints or revisions remain active.
  gcloud run services delete "${SERVICE_NAME}" \
    --region="${REGION}" \
    --project="${PROJECT_ID}" \
    --quiet
fi

# Check if the Artifact Registry Docker repository exists before deleting it and its images.
if gcloud artifacts repositories describe "${ARTIFACT_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Delete the regional Artifact Registry repository and all stored container tags.
  gcloud artifacts repositories delete "${ARTIFACT_REPO}" \
    --location="${REGION}" \
    --project="${PROJECT_ID}" \
    --quiet
fi

# Check if the temporary uploads Cloud Storage bucket exists before removing objects and the bucket.
if gcloud storage buckets describe "gs://${BUCKET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Delete the Cloud Storage bucket and any temporary objects inside it.
  gcloud storage rm --recursive "gs://${BUCKET_NAME}" --project="${PROJECT_ID}" --quiet
fi

# Check if the Secret Manager secret exists before deleting it.
if gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Delete the GEMINI_API_KEY Secret Manager secret and all versions.
  gcloud secrets delete "${SECRET_NAME}" --project="${PROJECT_ID}" --quiet
fi

# Check if the Cloud Run runtime service account exists before removing its project bindings and deleting it.
if gcloud iam service-accounts describe "${RUN_SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  for ROLE in roles/logging.logWriter roles/datastore.user; do
    # Remove project-level IAM role binding granted to the runtime service account.
    gcloud projects remove-iam-policy-binding "${PROJECT_ID}" \
      --member="serviceAccount:${RUN_SA_EMAIL}" \
      --role="${ROLE}" \
      --quiet >/dev/null 2>&1 || true
  done
  # Delete the dedicated Cloud Run runtime service account.
  gcloud iam service-accounts delete "${RUN_SA_EMAIL}" --project="${PROJECT_ID}" --quiet
fi

# Check if the Cloud Build deploy service account exists before removing its project bindings and deleting it.
if gcloud iam service-accounts describe "${BUILD_SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  for ROLE in roles/artifactregistry.writer roles/run.developer roles/logging.logWriter; do
    # Remove project-level IAM role binding granted to the Cloud Build service account.
    gcloud projects remove-iam-policy-binding "${PROJECT_ID}" \
      --member="serviceAccount:${BUILD_SA_EMAIL}" \
      --role="${ROLE}" \
      --quiet >/dev/null 2>&1 || true
  done
  # Delete the dedicated Cloud Build deployment service account.
  gcloud iam service-accounts delete "${BUILD_SA_EMAIL}" --project="${PROJECT_ID}" --quiet
fi

echo "==> Kavach compute, registry, bucket, secret, monitoring, and IAM resources deleted."
echo "    Note: Cloud Firestore data and Billing Budgets are intentionally left intact to prevent accidental data/alert loss."
echo "    To remove Firestore manually if decommissioning the entire project:"
echo "      gcloud firestore databases delete --database='(default)' --project='${PROJECT_ID}'"
