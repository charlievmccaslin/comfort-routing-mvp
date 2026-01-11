#!/usr/bin/env bash
set -euo pipefail

PROJECT=""
REGION="us-central1"
SERVICE="comfort-routing"
ENVS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project) PROJECT="$2"; shift 2;;
    --region) REGION="$2"; shift 2;;
    --service) SERVICE="$2"; shift 2;;
    --set-env) ENVS+=("$2"); shift 2;;
    *) echo "Unknown arg: $1"; exit 1;;
  esac
done

if [[ -z "$PROJECT" ]]; then
  echo "--project is required"
  exit 1
fi

gcloud config set project "$PROJECT" >/dev/null

# Build with Cloud Build
gcloud builds submit --tag "gcr.io/${PROJECT}/${SERVICE}:latest" .

# Deploy to Cloud Run
ENV_FLAGS=()
for kv in "${ENVS[@]:-}"; do
  ENV_FLAGS+=(--set-env-vars "$kv")
done

gcloud run deploy "$SERVICE" \
  --image "gcr.io/${PROJECT}/${SERVICE}:latest" \
  --region "$REGION" \
  --platform managed \
  --allow-unauthenticated \
  "${ENV_FLAGS[@]}"

echo "Deployed: $(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"
