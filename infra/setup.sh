#!/usr/bin/env bash
set -euo pipefail

# Idempotent Google Cloud bootstrap script for Kavach (Phase 2).
# Usage:
#   export PROJECT_ID="your-gcp-project-id"
#   export REGION="asia-south1"                  # optional, defaults to asia-south1
#   export BILLING_ACCOUNT_ID="012345-678901-ABCDEF" # optional, auto-detected if linked
#   export GEMINI_API_KEY="your-gemini-key"      # optional, can add secret version later
#   bash infra/setup.sh

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${REGION:-asia-south1}"
RUN_SA_NAME="kavach-run-sa"
BUILD_SA_NAME="kavach-build-sa"
ARTIFACT_REPO="kavach-repo"
SECRET_NAME="kavach-gemini-api-key"
BUDGET_AMOUNT_USD="${BUDGET_AMOUNT_USD:-5}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: Set PROJECT_ID (e.g. export PROJECT_ID=my-kavach-project) before running." >&2
  exit 1
fi

BUCKET_NAME="${PROJECT_ID}-kavach-uploads"
RUN_SA_EMAIL="${RUN_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
BUILD_SA_EMAIL="${BUILD_SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

echo "==> Bootstrapping Kavach infrastructure in project '${PROJECT_ID}' (${REGION})"

# Set the active gcloud project so all subsequent commands target the right project.
gcloud config set project "${PROJECT_ID}"

# Set the default Cloud Run region to asia-south1 (Mumbai) for low latency in India.
gcloud config set run/region "${REGION}"

# Enable required Google Cloud APIs for Cloud Run, Artifact Registry, Cloud Build, Secret Manager, Firestore, Storage, Billing Budgets, and Observability.
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com \
  storage.googleapis.com \
  billingbudgets.googleapis.com \
  logging.googleapis.com \
  monitoring.googleapis.com \
  --project="${PROJECT_ID}"

# Create the dedicated least-privilege runtime service account for Cloud Run if it does not already exist.
if ! gcloud iam service-accounts describe "${RUN_SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Provision the Cloud Run runtime service account.
  gcloud iam service-accounts create "${RUN_SA_NAME}" \
    --display-name="Kavach Cloud Run Runtime SA" \
    --description="Least-privilege runtime identity for Kavach web and API service" \
    --project="${PROJECT_ID}"
fi

# Create the dedicated least-privilege service account for Cloud Build deployments if it does not already exist.
if ! gcloud iam service-accounts describe "${BUILD_SA_EMAIL}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Provision the Cloud Build deployment service account.
  gcloud iam service-accounts create "${BUILD_SA_NAME}" \
    --display-name="Kavach Cloud Build Deploy SA" \
    --description="Builds container images and deploys Kavach to Cloud Run" \
    --project="${PROJECT_ID}"
fi

# Grant the runtime service account permission to write application logs to Cloud Logging.
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${RUN_SA_EMAIL}" \
  --role="roles/logging.logWriter" \
  --condition=None >/dev/null

# Grant the runtime service account permission to read/write Firestore documents if server-side Firestore access is used.
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${RUN_SA_EMAIL}" \
  --role="roles/datastore.user" \
  --condition=None >/dev/null

# Grant the build service account permission to push Docker images to Artifact Registry.
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${BUILD_SA_EMAIL}" \
  --role="roles/artifactregistry.writer" \
  --condition=None >/dev/null

# Grant the build service account permission to deploy Cloud Run services.
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${BUILD_SA_EMAIL}" \
  --role="roles/run.developer" \
  --condition=None >/dev/null

# Grant the build service account permission to write Cloud Build logs.
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${BUILD_SA_EMAIL}" \
  --role="roles/logging.logWriter" \
  --condition=None >/dev/null

# Allow the build service account to attach ONLY the dedicated runtime service account (not all project SAs).
gcloud iam service-accounts add-iam-policy-binding "${RUN_SA_EMAIL}" \
  --member="serviceAccount:${BUILD_SA_EMAIL}" \
  --role="roles/iam.serviceAccountUser" \
  --project="${PROJECT_ID}" >/dev/null

# Create a temporary lifecycle lifecycle.json file that auto-deletes objects after 1 day to keep storage at $0 and protect user privacy.
LIFECYCLE_FILE="$(mktemp)"
trap 'rm -f "${LIFECYCLE_FILE}"' EXIT
cat > "${LIFECYCLE_FILE}" <<'EOF'
{
  "rule": [
    {
      "action": { "type": "Delete" },
      "condition": { "age": 1 }
    }
  ]
}
EOF

# Create the secure Cloud Storage bucket (used only if optional media archival is enabled; default MVP processes media in-memory).
if ! gcloud storage buckets describe "gs://${BUCKET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Provision the private bucket in asia-south1 with uniform IAM access, public access prevention, and 1-day auto-delete.
  gcloud storage buckets create "gs://${BUCKET_NAME}" \
    --project="${PROJECT_ID}" \
    --location="${REGION}" \
    --uniform-bucket-level-access \
    --public-access-prevention \
    --lifecycle-file="${LIFECYCLE_FILE}"
else
  # Ensure the existing bucket retains the 1-day auto-delete lifecycle rule.
  gcloud storage buckets update "gs://${BUCKET_NAME}" \
    --lifecycle-file="${LIFECYCLE_FILE}"
fi

# Grant the runtime service account object read/write access scoped strictly to this single bucket.
gcloud storage buckets add-iam-policy-binding "gs://${BUCKET_NAME}" \
  --member="serviceAccount:${RUN_SA_EMAIL}" \
  --role="roles/storage.objectUser" >/dev/null

# Create the default Cloud Firestore database in asia-south1 (Native mode) if no default database exists yet.
if ! gcloud firestore databases describe --database="(default)" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Provision the Firestore Native database in Mumbai (asia-south1).
  gcloud firestore databases create \
    --database="(default)" \
    --location="${REGION}" \
    --type=firestore-native \
    --project="${PROJECT_ID}"
fi

# Create the Secret Manager secret for GEMINI_API_KEY if it does not already exist.
if ! gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Provision the secret container with automatic regional replication.
  gcloud secrets create "${SECRET_NAME}" \
    --replication-policy="automatic" \
    --project="${PROJECT_ID}"
fi

# Add a secret version automatically only when GEMINI_API_KEY is exported in the shell (never hardcode keys).
if [[ -n "${GEMINI_API_KEY:-}" ]]; then
  # Store the provided GEMINI_API_KEY as a new Secret Manager version from stdin.
  printf '%s' "${GEMINI_API_KEY}" | gcloud secrets versions add "${SECRET_NAME}" \
    --data-file=- \
    --project="${PROJECT_ID}"
fi

# Grant the runtime service account access ONLY to the kavach-gemini-api-key secret (resource-level least privilege).
gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
  --member="serviceAccount:${RUN_SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" \
  --project="${PROJECT_ID}" >/dev/null

# Create the Artifact Registry Docker repository in asia-south1 if it does not already exist.
if ! gcloud artifacts repositories describe "${ARTIFACT_REPO}" --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Provision the regional Docker repository for Cloud Run images.
  gcloud artifacts repositories create "${ARTIFACT_REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="Kavach container images" \
    --project="${PROJECT_ID}"
fi

# Resolve the linked Cloud Billing account ID if not explicitly passed via BILLING_ACCOUNT_ID.
BILLING_ACCOUNT_ID="${BILLING_ACCOUNT_ID:-$(gcloud billing projects describe "${PROJECT_ID}" --format='value(billingAccountName)' 2>/dev/null | sed 's|billingAccounts/||' || true)}"

if [[ -n "${BILLING_ACCOUNT_ID}" ]]; then
  BUDGET_DISPLAY_NAME="Kavach Monthly Cap (\$${BUDGET_AMOUNT_USD})"
  # Check if a matching budget alert already exists on this billing account to keep creation idempotent.
  EXISTING_BUDGET="$(gcloud billing budgets list --billing-account="${BILLING_ACCOUNT_ID}" --filter="displayName=\"${BUDGET_DISPLAY_NAME}\"" --format="value(name)" 2>/dev/null || true)"
  if [[ -z "${EXISTING_BUDGET}" ]]; then
    # Create a $5 monthly billing budget scoped to this project with alerts at 50%, 90%, and 100% spend.
    gcloud billing budgets create \
      --billing-account="${BILLING_ACCOUNT_ID}" \
      --display-name="${BUDGET_DISPLAY_NAME}" \
      --budget-amount="${BUDGET_AMOUNT_USD}USD" \
      --filter-projects="projects/${PROJECT_ID}" \
      --threshold-rule=percent=0.5,basis=current-spend \
      --threshold-rule=percent=0.9,basis=current-spend \
      --threshold-rule=percent=1.0,basis=current-spend
  else
    echo "==> Billing budget '${BUDGET_DISPLAY_NAME}' already exists (${EXISTING_BUDGET})"
  fi
else
  echo "WARNING: No linked billing account detected. Export BILLING_ACCOUNT_ID to create the \$${BUDGET_AMOUNT_USD} budget alert."
fi

echo "==> Phase 2 bootstrap complete."
echo "    Runtime SA:        ${RUN_SA_EMAIL}"
echo "    Build SA:          ${BUILD_SA_EMAIL}"
echo "    Bucket (1d TTL):   gs://${BUCKET_NAME}"
echo "    Artifact Repo:     ${REGION}-docker.pkg.dev/${PROJECT_ID}/${ARTIFACT_REPO}"
echo "    Secret:            ${SECRET_NAME}"
