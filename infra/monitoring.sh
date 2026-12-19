#!/usr/bin/env bash
set -euo pipefail

# Idempotent Cloud Logging metric & Cloud Monitoring alert setup for Kavach (Phase 6 — Operate).
# Usage:
#   export PROJECT_ID="geminisprint26del-4710"
#   export SERVICE_NAME="kavach"
#   export ALERT_EMAIL="ops@example.com"         # optional email channel for alert notifications
#   bash infra/monitoring.sh

PROJECT_ID="${PROJECT_ID:-$(gcloud config get-value project 2>/dev/null || true)}"
SERVICE_NAME="${SERVICE_NAME:-kavach}"
RATE_LIMIT_METRIC="kavach_rate_limit_hits"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: Set PROJECT_ID (e.g. export PROJECT_ID=geminisprint26del-4710) before running." >&2
  exit 1
fi

echo "==> Configuring Cloud Logging & Monitoring observability for '${SERVICE_NAME}' in '${PROJECT_ID}'"

# Check whether the custom log-based metric counting rate-limit blocks already exists.
if ! gcloud logging metrics describe "${RATE_LIMIT_METRIC}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  # Create a free-tier counter metric tracking per-IP rate-limit hits on /api/analyze and /api/speak.
  gcloud logging metrics create "${RATE_LIMIT_METRIC}" \
    --project="${PROJECT_ID}" \
    --description="Counts 429 rate-limit hits emitted by Kavach Gemini API endpoints" \
    --log-filter='resource.type="cloud_run_revision" AND jsonPayload.service="kavach" AND jsonPayload.event="rate_limit_exceeded"'
else
  # Update the log filter on the existing custom metric to keep the script idempotent.
  gcloud logging metrics update "${RATE_LIMIT_METRIC}" \
    --project="${PROJECT_ID}" \
    --description="Counts 429 rate-limit hits emitted by Kavach Gemini API endpoints" \
    --log-filter='resource.type="cloud_run_revision" AND jsonPayload.service="kavach" AND jsonPayload.event="rate_limit_exceeded"'
fi

CHANNELS_JSON="[]"
if [[ -n "${ALERT_EMAIL:-}" ]]; then
  # Look up any existing email notification channel matching ALERT_EMAIL so we do not create duplicates.
  EXISTING_CHANNEL="$(gcloud beta monitoring channels list \
    --project="${PROJECT_ID}" \
    --filter="type=\"email\" AND labels.email_address=\"${ALERT_EMAIL}\"" \
    --format="value(name)" 2>/dev/null | head -n 1 || true)"

  if [[ -z "${EXISTING_CHANNEL}" ]]; then
    # Create an email notification channel for Cloud Monitoring alerts.
    EXISTING_CHANNEL="$(gcloud beta monitoring channels create \
      --project="${PROJECT_ID}" \
      --display-name="Kavach Ops Email" \
      --type="email" \
      --channel-labels="email_address=${ALERT_EMAIL}" \
      --format="value(name)")"
  fi
  CHANNELS_JSON="[\"${EXISTING_CHANNEL}\"]"
  echo "    Using notification channel: ${EXISTING_CHANNEL}"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

ERROR_POLICY_NAME="Kavach Cloud Run 5xx Error Rate"
LATENCY_POLICY_NAME="Kavach Cloud Run P95 Latency > 10s"

cat > "${TMP_DIR}/error-policy.json" <<EOF
{
  "displayName": "${ERROR_POLICY_NAME}",
  "combiner": "OR",
  "notificationChannels": ${CHANNELS_JSON},
  "conditions": [
    {
      "displayName": "Cloud Run 5xx responses > 3 in 5 minutes",
      "conditionThreshold": {
        "filter": "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${SERVICE_NAME}\" AND metric.type = \"run.googleapis.com/request_count\" AND metric.labels.response_code_class = \"5xx\"",
        "aggregations": [
          {
            "alignmentPeriod": "300s",
            "perSeriesAligner": "ALIGN_SUM",
            "crossSeriesReducer": "REDUCE_SUM"
          }
        ],
        "comparison": "COMPARISON_GT",
        "thresholdValue": 3,
        "duration": "0s"
      }
    }
  ],
  "documentation": {
    "content": "Kavach Cloud Run service returned more than 3 HTTP 5xx responses within 5 minutes. Inspect structured logs in Cloud Logging (jsonPayload.service=\"kavach\" AND severity=\"ERROR\").",
    "mimeType": "text/markdown"
  }
}
EOF

cat > "${TMP_DIR}/latency-policy.json" <<EOF
{
  "displayName": "${LATENCY_POLICY_NAME}",
  "combiner": "OR",
  "notificationChannels": ${CHANNELS_JSON},
  "conditions": [
    {
      "displayName": "Cloud Run P95 request latency > 10,000 ms over 5 minutes",
      "conditionThreshold": {
        "filter": "resource.type = \"cloud_run_revision\" AND resource.labels.service_name = \"${SERVICE_NAME}\" AND metric.type = \"run.googleapis.com/request_latencies\"",
        "aggregations": [
          {
            "alignmentPeriod": "300s",
            "perSeriesAligner": "ALIGN_PERCENTILE_95",
            "crossSeriesReducer": "REDUCE_MAX"
          }
        ],
        "comparison": "COMPARISON_GT",
        "thresholdValue": 10000,
        "duration": "0s"
      }
    }
  ],
  "documentation": {
    "content": "Kavach P95 request latency exceeded 10 seconds over a 5-minute window. Check Gemini API upstream latency and Cloud Run cold-start metrics.",
    "mimeType": "text/markdown"
  }
}
EOF

# Check if the 5xx error alert policy already exists to keep execution idempotent.
EXISTING_ERROR_POLICY="$(gcloud monitoring policies list \
  --project="${PROJECT_ID}" \
  --filter="displayName=\"${ERROR_POLICY_NAME}\"" \
  --format="value(name)" 2>/dev/null | head -n 1 || true)"

if [[ -z "${EXISTING_ERROR_POLICY}" ]]; then
  # Create the Cloud Run 5xx error spike alert policy.
  gcloud monitoring policies create \
    --project="${PROJECT_ID}" \
    --policy-from-file="${TMP_DIR}/error-policy.json"
else
  echo "    Alert policy '${ERROR_POLICY_NAME}' already exists (${EXISTING_ERROR_POLICY})"
fi

# Check if the P95 latency alert policy already exists to keep execution idempotent.
EXISTING_LATENCY_POLICY="$(gcloud monitoring policies list \
  --project="${PROJECT_ID}" \
  --filter="displayName=\"${LATENCY_POLICY_NAME}\"" \
  --format="value(name)" 2>/dev/null | head -n 1 || true)"

if [[ -z "${EXISTING_LATENCY_POLICY}" ]]; then
  # Create the Cloud Run P95 latency > 10s alert policy.
  gcloud monitoring policies create \
    --project="${PROJECT_ID}" \
    --policy-from-file="${TMP_DIR}/latency-policy.json"
else
  echo "    Alert policy '${LATENCY_POLICY_NAME}' already exists (${EXISTING_LATENCY_POLICY})"
fi

echo "==> Phase 6 monitoring & log metrics configured ($0.00/month within GCP free tier)."
